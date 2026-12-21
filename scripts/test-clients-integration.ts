import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { MySqlDialect } from 'drizzle-orm/mysql-core';

// Exercise real client linking, client API, and appointment routes with an isolated mock database.
let responses: any[][] = [];
let writes: any[] = [];
let filters: string[] = [];
let selectOptions: { limit?: number; offset?: number }[] = [];
let nextInsertId = 500;
let nextInsertError: any = null;

const dialect = new MySqlDialect();

const database: any = {
  select() {
    assert.ok(responses.length > 0, 'Unexpected database read');
    const rows = responses.shift()!;
    const opts: { limit?: number; offset?: number } = {};
    selectOptions.push(opts);
    const query: any = {
      from() { return query; },
      innerJoin() { return query; },
      leftJoin() { return query; },
      where(condition: any) {
        if (condition) {
          filters.push(dialect.sqlToQuery(condition).sql);
        }
        return query;
      },
      orderBy() { return query; },
      groupBy() { return query; },
      limit(value: number) {
        opts.limit = value;
        return query;
      },
      offset(value: number) {
        opts.offset = value;
        return query;
      },
      for() { return query; },
      then(onResult: any, onError: any) {
        return Promise.resolve(rows).then(onResult, onError);
      }
    };
    return query;
  },
  update(table: any) {
    return {
      set(values: any) {
        return {
          async where(condition: any) {
            if (condition) filters.push(dialect.sqlToQuery(condition).sql);
            writes.push({ type: 'update', table, values });
          }
        };
      }
    };
  },
  delete(table: any) {
    return {
      async where(condition: any) {
        if (condition) filters.push(dialect.sqlToQuery(condition).sql);
        writes.push({ type: 'delete', table });
      }
    };
  },
  insert(table: any) {
    return {
      async values(values: any) {
        if (nextInsertError) {
          const err = nextInsertError;
          nextInsertError = null;
          throw err;
        }
        const id = nextInsertId++;
        writes.push({ type: 'insert', table, values, insertId: id });
        return [{ insertId: id }];
      }
    };
  },
  async transaction(run: any) {
    const before = writes.slice();
    try {
      return await run(database);
    } catch (error) {
      writes = before;
      throw error;
    }
  }
};

(globalThis as any).__clientTestDb = database;
let sentConfirmations: any[] = [];
let sentNotifications: any[] = [];
(globalThis as any).__clientTestConfirmations = sentConfirmations;
(globalThis as any).__clientTestNotifications = sentNotifications;

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  resolve: { alias: { $lib: resolve('src/lib') } },
  plugins: [
    {
      name: 'isolated-client-database',
      enforce: 'pre',
      resolveId(id) {
        const normalized = id.replaceAll('\\', '/');
        if (/\/lib\/server\/db(?:\/index)?$/.test(normalized)) return '\0test-db';
        if (/\/lib\/server\/scheduling$/.test(normalized)) return '\0test-scheduling';
        if (/\/lib\/server\/mail\/sendBookingConfirmation$/.test(normalized)) return '\0test-mail-confirm';
        if (/\/lib\/server\/mail\/sendBookingNotification$/.test(normalized)) return '\0test-mail-notify';
        if (/\/lib\/server\/rateLimit$/.test(normalized)) return '\0test-ratelimit';
        if (id === '$env/static/public') return '\0test-public-env';
      },
      load(id) {
        if (id === '\0test-db') return 'export const db = globalThis.__clientTestDb;';
        if (id === '\0test-scheduling') {
          return `
            export class SchedulingError extends Error {
              constructor(message, status, code) { super(message); this.status = status; this.code = code; }
            }
            export const formatDateKey = (v) => String(v);
            export const formatTimeKey = (v) => (v ? String(v) : null);
            export const validateAppointmentConfiguration = async (_tx, input) => ({
              service: { id: input.serviceId, name: 'Fade', duration: 45, price: '45.00' },
              resolvedStaffId: input.staffId ?? 2,
              barberName: 'Cyrus',
              appointmentDate: new Date(input.date + 'T00:00:00Z'),
              addOns: [],
              totalDuration: 45
            });
          `;
        }
        if (id === '\0test-mail-confirm') return 'export const sendBookingConfirmation = async (opts) => { globalThis.__clientTestConfirmations.push(opts); return { ok: true }; };';
        if (id === '\0test-mail-notify') return 'export const sendBookingNotification = async (opts) => { globalThis.__clientTestNotifications.push(opts); return { ok: true }; };';
        if (id === '\0test-ratelimit') return 'export const rateLimit = () => ({ allowed: true, retryAfterMs: 0 }); export const getClientIp = () => "127.0.0.1";';
        if (id === '\0test-public-env') return 'export const PUBLIC_SITE_URL = "https://cyrusbarbershop.nl";';
      }
    }
  ]
});

let passed = 0;

try {
  const { resolveOrCreateClientForAppointment, ClientError } = await server.ssrLoadModule('/src/lib/server/clients.ts');
  const clientsApi = await server.ssrLoadModule('/src/routes/admin/api/clients/+server.ts');
  const publicApptsApi = await server.ssrLoadModule('/src/routes/api/appointments/+server.ts');
  const adminApptsApi = await server.ssrLoadModule('/src/routes/admin/api/appointments/+server.ts');
  const { appointments, clients } = await server.ssrLoadModule('/src/lib/server/db/schema.ts');

  async function check(name: string, run: () => Promise<void>) {
    responses = [];
    writes = [];
    filters = [];
    selectOptions = [];
    nextInsertError = null;
    nextInsertId = 500;
    sentConfirmations.length = 0;
    sentNotifications.length = 0;
    await run();
    assert.equal(responses.length, 0, 'All queued DB responses must be consumed');
    passed++;
    console.log(`PASS ${name}`);
  }

  function makeAdminEvent(method: string, opts: { body?: any; query?: string; role?: 'owner' | 'manager' | 'staff' | null; userId?: number } = {}) {
    const url = new URL(`http://localhost/admin/api/clients${opts.query ? `?${opts.query}` : ''}`);
    const request = new Request(url.toString(), {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method !== 'GET' && method !== 'HEAD' && opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    });
    return {
      url,
      request,
      locals: {
        user: opts.role ? { id: opts.userId ?? 1, role: opts.role, email: 'test@cyrus.nl', displayName: 'Test', isBarber: true } : null
      }
    };
  }

  // ── 1. Auto-linking & resolveOrCreateClientForAppointment ──

  await check('creates a new client when email/phone are unknown', async () => {
    responses = [[], []]; // lookup by email -> empty, lookup by normalizedPhone -> empty
    const resolved = await resolveOrCreateClientForAppointment(database, {
      clientName: '  Pieter Post ',
      clientEmail: 'Pieter@Example.nl ',
      clientPhone: '06-12345678'
    });
    assert.equal(resolved.clientId, 500);
    assert.equal(resolved.clientName, 'Pieter Post');
    assert.equal(resolved.clientEmail, 'pieter@example.nl');
    assert.equal(resolved.clientPhone, '06-12345678');
    assert.equal(writes.length, 1);
    assert.equal(writes[0].table, clients);
    assert.equal(writes[0].values.email, 'pieter@example.nl');
    assert.equal(writes[0].values.normalizedPhone, '+31612345678');
  });

  await check('matches by case-insensitive email and enriches empty phone', async () => {
    const existing = {
      id: 42,
      name: 'Pieter Post',
      email: 'pieter@example.nl',
      phone: null,
      normalizedPhone: null,
      notes: 'Graag laag opscheren'
    };
    responses = [
      [existing], // email match
      []          // phone owner check -> free
    ];
    const resolved = await resolveOrCreateClientForAppointment(database, {
      clientName: 'P. Post',
      clientEmail: 'PIETER@EXAMPLE.NL',
      clientPhone: '06 12345678'
    });
    assert.equal(resolved.clientId, 42);
    assert.equal(resolved.clientNotes, 'Graag laag opscheren');
    assert.equal(writes.length, 1);
    assert.equal(writes[0].type, 'update');
    assert.deepEqual(writes[0].values, {
      phone: '06 12345678',
      normalizedPhone: '+31612345678'
    });
  });

  await check('matches by normalized phone across formats and enriches empty email', async () => {
    const existing = {
      id: 43,
      name: 'Klaas Vaak',
      email: null,
      phone: '06 98765432',
      normalizedPhone: '+31698765432',
      notes: null
    };
    responses = [
      [],         // email lookup -> empty
      [existing], // normalizedPhone match (+31698765432)
      []          // email owner check -> free
    ];
    const resolved = await resolveOrCreateClientForAppointment(database, {
      clientName: 'Klaas Vaak',
      clientEmail: 'Klaas@Example.nl',
      clientPhone: '+31 6 98765432'
    });
    assert.equal(resolved.clientId, 43);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].type, 'update');
    assert.deepEqual(writes[0].values, { email: 'klaas@example.nl' });
  });

  await check('never overwrites existing non-empty email, phone, or name on match', async () => {
    const existing = {
      id: 44,
      name: 'Bram Jansen',
      email: 'bram@example.nl',
      phone: '06 11112222',
      normalizedPhone: '+31611112222',
      notes: null
    };
    responses = [[existing]];
    const resolved = await resolveOrCreateClientForAppointment(database, {
      clientName: 'Bram Typfout',
      clientEmail: 'bram@example.nl',
      clientPhone: '06 99998888'
    });
    assert.equal(resolved.clientId, 44);
    assert.equal(writes.length, 0);
  });

  await check('skips enrichment when candidate phone already belongs to another client', async () => {
    const existing = {
      id: 45,
      name: 'Sander',
      email: 'sander@example.nl',
      phone: null,
      normalizedPhone: null,
      notes: null
    };
    responses = [
      [existing],   // email match
      [{ id: 99 }]  // phone already owned by client 99
    ];
    const resolved = await resolveOrCreateClientForAppointment(database, {
      clientName: 'Sander',
      clientEmail: 'sander@example.nl',
      clientPhone: '06 55554444'
    });
    assert.equal(resolved.clientId, 45);
    assert.equal(writes.length, 0);
  });

  await check('walk-in without email or phone leaves clientId null and creates no client row', async () => {
    const resolved = await resolveOrCreateClientForAppointment(database, {
      clientName: 'Walk-in Jan'
    });
    assert.equal(resolved.clientId, null);
    assert.equal(resolved.clientName, 'Walk-in Jan');
    assert.equal(resolved.clientEmail, '');
    assert.equal(resolved.clientPhone, null);
    assert.equal(writes.length, 0);
  });

  await check('explicit clientId links directly and throws 404 when missing', async () => {
    responses = [[{
      id: 77,
      name: 'Vaste Klant',
      email: 'vast@example.nl',
      phone: '06 22223333',
      normalizedPhone: '+31622223333',
      notes: 'Alleen schaar'
    }]];
    const ok = await resolveOrCreateClientForAppointment(database, {
      clientId: 77,
      clientName: 'Vaste Klant',
      clientEmail: 'vast@example.nl',
      clientPhone: '06 22223333'
    });
    assert.equal(ok.clientId, 77);
    assert.equal(ok.clientNotes, 'Alleen schaar');

    responses = [[]];
    await assert.rejects(
      resolveOrCreateClientForAppointment(database, {
        clientId: 999,
        clientName: 'Onbekend'
      }),
      (err: any) => err instanceof ClientError && err.status === 404 && err.code === 'CLIENT_NOT_FOUND'
    );
  });

  await check('recovers cleanly on concurrent ER_DUP_ENTRY insert race', async () => {
    const winner = {
      id: 88,
      name: 'Race Klant',
      email: 'race@example.nl',
      phone: null,
      normalizedPhone: null,
      notes: null
    };
    nextInsertError = { code: 'ER_DUP_ENTRY', errno: 1062 };
    responses = [
      [],       // initial email lookup -> miss
      [winner]  // re-query after ER_DUP_ENTRY -> hit
    ];
    const resolved = await resolveOrCreateClientForAppointment(database, {
      clientName: 'Race Klant',
      clientEmail: 'race@example.nl'
    });
    assert.equal(resolved.clientId, 88);
    assert.equal(writes.length, 0);
  });

  // ── 2. /admin/api/clients permissions & validation ──

  await check('clients API blocks anonymous requests with 401 across all methods', async () => {
    for (const method of ['GET', 'POST', 'PATCH', 'DELETE'] as const) {
      const res = await clientsApi[method](makeAdminEvent(method, { body: { id: 1 }, role: null }));
      assert.equal(res.status, 401);
    }
  });

  await check('staff can search/create clients and gets staff-scoped appointment history', async () => {
    responses = [[{ id: 5, name: 'Daan', email: 'daan@example.nl', phone: '06 12341234', notes: null }]];
    const searchRes = await clientsApi.GET(makeAdminEvent('GET', { query: 'mode=autocomplete&q=daan', role: 'staff', userId: 7 }));
    assert.equal(searchRes.status, 200);
    assert.equal((await searchRes.json()).clients.length, 1);

    responses = [
      [{ id: 5, name: 'Daan', email: 'daan@example.nl', phone: '06 12341234', normalizedPhone: '+31612341234', notes: null }],
      [{ id: 101, date: '2026-12-03', timeSlot: '10:00', status: 'confirmed', notes: null, serviceId: 1, serviceName: 'Fade', duration: 45, staffId: 7, barberName: 'Barber 7' }]
    ];
    const detailRes = await clientsApi.GET(makeAdminEvent('GET', { query: 'id=5', role: 'staff', userId: 7 }));
    assert.equal(detailRes.status, 200);
    assert.match(filters.at(-1) ?? '', /`appointments`\.`staff_id`\s*=\s*\?/);

    responses = [[], []]; // duplicate email/phone checks
    const createRes = await clientsApi.POST(makeAdminEvent('POST', {
      body: { name: 'Nieuwe Klant', email: 'nieuw@example.nl', phone: '06 33334444' },
      role: 'staff',
      userId: 7
    }));
    assert.equal(createRes.status, 201);
    assert.equal((await createRes.json()).client.id, 500);
  });

  await check('staff is forbidden (403) from editing or deleting clients', async () => {
    const patchRes = await clientsApi.PATCH(makeAdminEvent('PATCH', {
      body: { id: 5, name: 'Gewijzigd' },
      role: 'staff',
      userId: 7
    }));
    assert.equal(patchRes.status, 403);

    const deleteRes = await clientsApi.DELETE(makeAdminEvent('DELETE', {
      body: { id: 5 },
      role: 'staff',
      userId: 7
    }));
    assert.equal(deleteRes.status, 403);
    assert.equal(writes.length, 0);
  });

  await check('owner and manager can update and delete clients, and duplicates return 409', async () => {
    // Duplicate email on POST -> 409
    responses = [[{ id: 10 }]];
    const dupRes = await clientsApi.POST(makeAdminEvent('POST', {
      body: { name: 'Dubbel', email: 'dubbel@example.nl' },
      role: 'manager'
    }));
    assert.equal(dupRes.status, 409);

    // Owner PATCH -> 200
    responses = [
      [{ id: 5, name: 'Daan', email: 'daan@example.nl', phone: null, normalizedPhone: null, notes: null }],
      [], // duplicate email check
      []  // duplicate phone check
    ];
    const patchRes = await clientsApi.PATCH(makeAdminEvent('PATCH', {
      body: { id: 5, name: 'Daan Bijgewerkt', email: 'daan@example.nl', phone: '06 44445555', notes: 'Vaste klant' },
      role: 'owner'
    }));
    assert.equal(patchRes.status, 200);
    const patchBody = await patchRes.json();
    assert.equal(patchBody.client.normalizedPhone, '+31644445555');

    // Manager DELETE -> 200
    responses = [[{ id: 5 }]];
    const delRes = await clientsApi.DELETE(makeAdminEvent('DELETE', {
      body: { id: 5 },
      role: 'manager'
    }));
    assert.equal(delRes.status, 200);
    assert.equal(writes.at(-1).type, 'delete');
  });

  await check('clients API returns 400 for invalid payloads or invalid IDs', async () => {
    const badGet = await clientsApi.GET(makeAdminEvent('GET', { query: 'id=abc', role: 'owner' }));
    assert.equal(badGet.status, 400);

    const badPost = await clientsApi.POST(makeAdminEvent('POST', { body: { name: 'A' }, role: 'owner' }));
    assert.equal(badPost.status, 400);

    const badDelete = await clientsApi.DELETE(makeAdminEvent('DELETE', { body: { id: -5 }, role: 'owner' }));
    assert.equal(badDelete.status, 400);
  });

  await check('clients API defaults to limit=25, offset=0 and returns pagination metadata', async () => {
    const pageRows = Array.from({ length: 25 }, (_, i) => ({
      id: i + 1,
      name: `Klant ${i + 1}`,
      email: `klant${i + 1}@example.nl`,
      phone: null,
      normalizedPhone: null,
      notes: null
    }));
    responses = [
      pageRows,
      [{ count: 60 }],
      [{ clientId: 1, appointmentCount: 3, lastAppointmentDate: '2026-11-30' }]
    ];

    const res = await clientsApi.GET(makeAdminEvent('GET', { role: 'owner' }));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(selectOptions[0]?.limit, 25);
    assert.equal(selectOptions[0]?.offset, 0);
    assert.equal(body.clients.length, 25);
    assert.equal(body.total, 60);
    assert.equal(body.limit, 25);
    assert.equal(body.offset, 0);
    assert.equal(body.hasMore, true);
  });

  await check('clients API supports offset and page parameters and computes hasMore accurately', async () => {
    const page2Rows = Array.from({ length: 25 }, (_, i) => ({
      id: i + 26,
      name: `Klant ${i + 26}`,
      email: null,
      phone: null,
      normalizedPhone: null,
      notes: null
    }));
    responses = [page2Rows, [{ count: 60 }], []];

    const page2Res = await clientsApi.GET(makeAdminEvent('GET', { query: 'limit=25&offset=25', role: 'owner' }));
    assert.equal(page2Res.status, 200);
    const page2Body = await page2Res.json();
    assert.equal(selectOptions[0]?.limit, 25);
    assert.equal(selectOptions[0]?.offset, 25);
    assert.equal(page2Body.hasMore, true);

    selectOptions = [];
    const lastPageRows = Array.from({ length: 10 }, (_, i) => ({
      id: i + 51,
      name: `Klant ${i + 51}`,
      email: null,
      phone: null,
      normalizedPhone: null,
      notes: null
    }));
    responses = [lastPageRows, [{ count: 60 }], []];

    const page3Res = await clientsApi.GET(makeAdminEvent('GET', { query: 'page=3&limit=25', role: 'owner' }));
    assert.equal(page3Res.status, 200);
    const page3Body = await page3Res.json();
    assert.equal(selectOptions[0]?.limit, 25);
    assert.equal(selectOptions[0]?.offset, 50);
    assert.equal(page3Body.offset, 50);
    assert.equal(page3Body.hasMore, false);
  });

  await check('clients API clamps limit to max 100 and negative offset to 0', async () => {
    responses = [[], [{ count: 0 }]];
    const res = await clientsApi.GET(makeAdminEvent('GET', { query: 'limit=500&offset=-15', role: 'owner' }));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(selectOptions[0]?.limit, 100);
    assert.equal(selectOptions[0]?.offset, 0);
    assert.equal(body.limit, 100);
    assert.equal(body.offset, 0);
    assert.equal(body.hasMore, false);
  });

  // ── 3. Public & Admin Appointment Integration ──

  await check('public POST /api/appointments ignores spoofed clientId and auto-links by email', async () => {
    const realClient = {
      id: 321,
      name: 'Echte Klant',
      email: 'echt@example.nl',
      phone: '06 12345678',
      normalizedPhone: '+31612345678',
      notes: null
    };
    responses = [[realClient]]; // lookup by email (never by spoofed clientId 999)
    const req = new Request('http://localhost/api/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serviceId: 1,
        staffId: 2,
        clientId: 999,
        date: '2026-12-10',
        timeSlot: '11:00',
        clientName: 'Echte Klant',
        clientEmail: 'echt@example.nl',
        clientPhone: '06 12345678'
      })
    });
    const res = await publicApptsApi.POST({ request: req });
    assert.equal(res.status, 201);
    const insertAppt = writes.find((w) => w.table === appointments);
    assert.ok(insertAppt);
    assert.equal(insertAppt.values.clientId, 321);
    assert.equal(sentConfirmations.length, 1);
    assert.equal(sentConfirmations[0].to, 'echt@example.nl');
    assert.equal(sentNotifications.length, 1);
    assert.equal(sentNotifications[0].source, 'website');
  });

  await check('admin POST /admin/api/appointments links explicit clientId, sends confirmation and owner notification', async () => {
    const selected = {
      id: 222,
      name: 'Gekozen Klant',
      email: 'gekozen@example.nl',
      phone: '06 77778888',
      normalizedPhone: '+31677778888',
      notes: 'Graag met mes'
    };
    responses = [[selected]];
    const req = new Request('http://localhost/admin/api/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serviceId: 1,
        staffId: 2,
        clientId: 222,
        date: '2026-12-10',
        timeSlot: '14:00',
        clientName: 'Gekozen Klant',
        clientEmail: 'gekozen@example.nl',
        clientPhone: '06 77778888'
      })
    });
    const res = await adminApptsApi.POST({
      request: req,
      locals: { user: { id: 1, role: 'owner', email: 'owner@cyrus.nl', displayName: 'Owner', isBarber: true } }
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.appointment.clientId, 222);
    assert.equal(body.appointment.clientNotes, 'Graag met mes');
    assert.equal(sentConfirmations.length, 1);
    assert.equal(sentConfirmations[0].to, 'gekozen@example.nl');
    assert.equal(sentNotifications.length, 1);
    assert.equal(sentNotifications[0].source, 'admin');
  });

  await check('admin walk-in POST /admin/api/appointments without email skips client confirmation but sends owner notification', async () => {
    const req = new Request('http://localhost/admin/api/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serviceId: 1,
        staffId: 2,
        date: '2026-12-10',
        timeSlot: '15:00',
        clientName: 'Walk-in Piet'
      })
    });
    const res = await adminApptsApi.POST({
      request: req,
      locals: { user: { id: 1, role: 'owner', email: 'owner@cyrus.nl', displayName: 'Owner', isBarber: true } }
    });
    assert.equal(res.status, 201);
    assert.equal(sentConfirmations.length, 0);
    assert.equal(sentNotifications.length, 1);
    assert.equal(sentNotifications[0].source, 'admin');
    assert.equal(sentNotifications[0].clientEmail, null);
  });

  console.log(`${passed} client integration checks passed.`);
} finally {
  await server.close();
  delete (globalThis as any).__clientTestDb;
  delete (globalThis as any).__clientTestConfirmations;
  delete (globalThis as any).__clientTestNotifications;
}
