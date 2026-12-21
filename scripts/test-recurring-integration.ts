import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { MySqlDialect } from 'drizzle-orm/mysql-core';

// Exercise real recurring evaluation, /admin/api/recurring routes, and /admin/clients page load with an isolated mock database.
let responses: any[][] = [];
let writes: any[] = [];
let filters: string[] = [];
let nextInsertId = 700;
let updateAffectedRows = 3;

const dialect = new MySqlDialect();

const database: any = {
  select() {
    assert.ok(responses.length > 0, 'Unexpected database read');
    const rows = responses.shift()!;
    const query: any = {
      from() { return query; },
      innerJoin() { return query; },
      leftJoin() { return query; },
      where(condition: any) {
        if (condition) filters.push(dialect.sqlToQuery(condition).sql);
        return query;
      },
      orderBy() { return query; },
      groupBy() { return query; },
      limit() { return query; },
      offset() { return query; },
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
            return [{ affectedRows: updateAffectedRows }];
          }
        };
      }
    };
  },
  insert(table: any) {
    return {
      async values(values: any) {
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

(globalThis as any).__recurringTestDb = database;
let sentConfirmations: any[] = [];
let sentNotifications: any[] = [];
(globalThis as any).__recurringTestConfirmations = sentConfirmations;
(globalThis as any).__recurringTestNotifications = sentNotifications;

let validateOverride: ((input: { date: string; timeSlot: string; staffId: number | null; serviceId: number }) => Promise<void>) | null = null;
(globalThis as any).__recurringTestValidate = async (
  _db: any,
  input: { date: string; timeSlot: string; staffId: number | null; serviceId: number }
) => {
  if (validateOverride) {
    await validateOverride(input);
  }
  return {
    service: { id: input.serviceId, name: 'Fade', duration: 45, price: '35.00', category: 'hair', isActive: true },
    addOns: [],
    totalDuration: 45,
    barberName: 'Daan Vermeer',
    resolvedStaffId: input.staffId ?? 2,
    appointmentDate: new Date(`${input.date}T00:00:00`)
  };
};

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  resolve: { alias: { $lib: resolve('src/lib') } },
  plugins: [
    {
      name: 'isolated-recurring-database',
      enforce: 'pre',
      resolveId(id) {
        const normalized = id.replaceAll('\\', '/');
        if (/\/lib\/server\/db(?:\/index)?$/.test(normalized)) return '\0test-db';
        if (/\/lib\/server\/scheduling$/.test(normalized)) return '\0test-scheduling';
        if (/\/lib\/server\/mail\/sendBookingConfirmation$/.test(normalized)) return '\0test-mail-confirm';
        if (/\/lib\/server\/mail\/sendBookingNotification$/.test(normalized)) return '\0test-mail-notify';
        if (id === '$env/static/public') return '\0test-public-env';
      },
      load(id) {
        if (id === '\0test-db') return 'export const db = globalThis.__recurringTestDb;';
        if (id === '\0test-mail-confirm') return 'export const sendBookingConfirmation = async (opts) => { globalThis.__recurringTestConfirmations.push(opts); return { ok: true }; };';
        if (id === '\0test-mail-notify') return 'export const sendBookingNotification = async (opts) => { globalThis.__recurringTestNotifications.push(opts); return { ok: true }; };';
        if (id === '\0test-public-env') return 'export const PUBLIC_SITE_URL = "https://cyrusbarbershop.nl";';
        if (id === '\0test-scheduling') {
          return `
            export class SchedulingError extends Error {
              constructor(message, status = 400, code = 'INVALID_SCHEDULE') {
                super(message);
                this.status = status;
                this.code = code;
              }
            }
            export function formatDateKey(value) {
              if (typeof value === 'string') return value.slice(0, 10);
              return value.getFullYear() + '-' + String(value.getMonth() + 1).padStart(2, '0') + '-' + String(value.getDate()).padStart(2, '0');
            }
            export function formatTimeKey(value) {
              return value ? value.slice(0, 5) : null;
            }
            export function timeToMinutes(value) {
              const match = /^([01]\\d|2[0-3]):([0-5]\\d)(?::[0-5]\\d)?$/.exec(value);
              if (!match) throw new SchedulingError('Ongeldig tijdstip');
              return Number(match[1]) * 60 + Number(match[2]);
            }
            export function validateAppointmentConfiguration(db, input, opts) {
              return globalThis.__recurringTestValidate(db, input, opts);
            }
          `;
        }
      }
    }
  ]
});

let passed = 0;

try {
  const { evaluateRecurringOccurrences } = await server.ssrLoadModule('/src/lib/server/recurring.ts');
  const { SchedulingError } = await server.ssrLoadModule('$lib/server/scheduling');
  const recurringApi = await server.ssrLoadModule('/src/routes/admin/api/recurring/+server.ts');
  const clientsPageServer = await server.ssrLoadModule('/src/routes/admin/clients/+page.server.ts');
  const { appointments, recurringSeries } = await server.ssrLoadModule('/src/lib/server/db/schema.ts');

  async function check(name: string, run: () => Promise<void>) {
    responses = [];
    writes = [];
    filters = [];
    nextInsertId = 700;
    updateAffectedRows = 3;
    validateOverride = null;
    sentConfirmations.length = 0;
    sentNotifications.length = 0;
    await run();
    assert.equal(responses.length, 0, 'All queued DB responses must be consumed');
    passed++;
    console.log(`PASS ${name}`);
  }

  function makeEvent(
    method: string,
    opts: { body?: any; query?: string; role?: 'owner' | 'manager' | 'staff' | null; userId?: number } = {}
  ) {
    const url = new URL(`http://localhost/admin/api/recurring${opts.query ? `?${opts.query}` : ''}`);
    const request = new Request(url.toString(), {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method !== 'GET' && method !== 'HEAD' && opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    });
    return {
      url,
      request,
      locals: {
        user: opts.role ? { id: opts.userId ?? 1, role: opts.role, email: 'owner@cyrus.nl', displayName: 'Owner', isBarber: true } : null
      }
    };
  }

  // ── 1. evaluateRecurringOccurrences hardening ──

  await check('evaluateRecurringOccurrences marks past dates and past times today as unavailable', async () => {
    const fixedNow = new Date('2026-12-04T14:30:00');
    const results = await evaluateRecurringOccurrences(
      database,
      {
        serviceId: 1,
        staffId: 2,
        startDate: '2026-12-04',
        timeSlot: '10:00',
        frequency: 'weekly',
        occurrences: 2
      },
      { now: fixedNow }
    );
    assert.equal(results[0].available, false);
    assert.equal(results[0].code, 'PAST_TIME');
    assert.equal(results[1].available, true);

    const pastResults = await evaluateRecurringOccurrences(
      database,
      {
        serviceId: 1,
        staffId: 2,
        startDate: '2026-12-01',
        timeSlot: '10:00',
        frequency: 'weekly',
        occurrences: 2
      },
      { now: fixedNow }
    );
    assert.equal(pastResults[0].available, false);
    assert.equal(pastResults[0].code, 'PAST_DATE');
    assert.equal(pastResults[1].available, true);
  });

  await check('evaluateRecurringOccurrences throws SchedulingError 400 on invalid calendar date', async () => {
    await assert.rejects(
      evaluateRecurringOccurrences(database, {
        serviceId: 1,
        staffId: 2,
        startDate: '2026-02-30',
        timeSlot: '10:00',
        frequency: 'monthly',
        occurrences: 3
      }),
      (err: any) => err instanceof SchedulingError && err.status === 400 && err.code === 'INVALID_DATE'
    );
  });

  // ── 2. /admin/clients/+page.server.ts load ──

  await check('clients page server load returns services, staff, openingHours, and staffSchedules', async () => {
    const serviceRows = [{ id: 1, name: 'Fade', price: '35.00', duration: 45, category: 'hair' }];
    const staffRows = [{ id: 2, displayName: 'Daan Vermeer', role: 'staff' }];
    const hoursRows = [{ dayOfWeek: 1, openTime: '09:00:00', closeTime: '20:00:00' }];
    const scheduleRows = [{ staffId: 2, dayOfWeek: 1, openTime: '09:30:00', closeTime: '18:00:00' }];

    responses = [
      [], // listClientsWithStats rows
      [{ count: 0 }], // listClientsWithStats total
      serviceRows,
      staffRows,
      hoursRows,
      scheduleRows
    ];

    const loaded = await clientsPageServer.load({
      locals: { user: { id: 1, role: 'owner', email: 'owner@cyrus.nl', displayName: 'Owner', isBarber: true } },
      url: new URL('http://localhost/admin/clients')
    });

    assert.deepEqual(loaded.services, serviceRows);
    assert.deepEqual(loaded.staff, staffRows);
    assert.deepEqual(loaded.openingHours, [{ dayOfWeek: 1, openTime: '09:00', closeTime: '20:00' }]);
    assert.deepEqual(loaded.staffSchedules, [{ staffId: 2, dayOfWeek: 1, openTime: '09:30', closeTime: '18:00' }]);
  });

  await check('clients page server load scopes staff dropdown to own id for staff role', async () => {
    responses = [
      [], // listClientsWithStats rows
      [{ count: 0 }], // listClientsWithStats total
      [],
      [{ id: 2, displayName: 'Daan Vermeer', role: 'staff' }],
      [],
      []
    ];

    await clientsPageServer.load({
      locals: { user: { id: 2, role: 'staff', email: 'daan@cyrus.nl', displayName: 'Daan Vermeer', isBarber: true } },
      url: new URL('http://localhost/admin/clients')
    });

    assert.ok(filters.some((f) => /`users`\.`id`\s*=\s*\?/.test(f)), 'Staff query must scope to user id');
  });

  // ── 3. /admin/api/recurring POST, GET, DELETE ──

  await check('POST /admin/api/recurring dryRun returns occurrences without DB writes', async () => {
    const client = { id: 10, name: 'Arjan Kramer', email: 'arjan@example.nl', phone: '06 12345678' };
    responses = [[client]];
    validateOverride = async (input) => {
      if (input.date === '2027-01-12') {
        throw new SchedulingError('Dit moment overlapt met een bestaande afspraak', 409, 'OVERLAP');
      }
    };

    const res = await recurringApi.POST(
      makeEvent('POST', {
        role: 'owner',
        body: {
          clientId: 10,
          serviceId: 1,
          staffId: 2,
          frequency: 'weekly',
          startDate: '2027-01-05',
          timeSlot: '10:00',
          occurrences: 3,
          dryRun: true
        }
      })
    );

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.availableCount, 2);
    assert.equal(body.conflictCount, 1);
    assert.equal(writes.length, 0);
    assert.equal(sentConfirmations.length, 0);
    assert.equal(sentNotifications.length, 0);
  });

  await check('POST /admin/api/recurring creates series, skips conflicts, and dispatches confirmation + notification mails', async () => {
    const client = { id: 10, name: 'Arjan Kramer', email: 'arjan@example.nl', phone: '06 12345678' };
    const createdRow = {
      id: 700,
      clientId: 10,
      serviceId: 1,
      staffId: 2,
      frequency: 'weekly',
      timeSlot: '10:00',
      startDate: new Date('2027-01-05T00:00:00'),
      occurrences: 3,
      notes: 'Vaste plek',
      isActive: true,
      createdBy: 1,
      createdAt: new Date('2026-12-04T12:00:00Z'),
      serviceName: 'Fade',
      serviceDuration: 45,
      servicePrice: '35.00',
      barberName: 'Daan Vermeer'
    };
    responses = [[client], [createdRow]];
    validateOverride = async (input) => {
      if (input.date === '2027-01-12') {
        throw new SchedulingError('Bezet', 409, 'OVERLAP');
      }
    };

    const res = await recurringApi.POST(
      makeEvent('POST', {
        role: 'owner',
        body: {
          clientId: 10,
          serviceId: 1,
          staffId: 2,
          frequency: 'weekly',
          startDate: '2027-01-05',
          timeSlot: '10:00',
          occurrences: 3,
          notes: 'Vaste plek',
          dryRun: false,
          skipConflicts: true
        }
      })
    );

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.createdCount, 2);
    assert.equal(body.skippedCount, 1);
    assert.equal(writes.length, 2);
    assert.equal(writes[0].table, recurringSeries);
    assert.equal(writes[1].table, appointments);
    assert.equal(writes[1].values.length, 2);
    assert.equal(writes[1].values[0].recurringSeriesId, 700);
    assert.equal(sentConfirmations.length, 1);
    assert.equal(sentConfirmations[0].to, 'arjan@example.nl');
    assert.deepEqual(sentConfirmations[0].recurring.dates, ['2027-01-05', '2027-01-19']);
    assert.equal(sentConfirmations[0].recurring.skippedCount, 1);
    assert.equal(sentNotifications.length, 1);
    assert.equal(sentNotifications[0].source, 'admin');
    assert.deepEqual(sentNotifications[0].recurring.dates, ['2027-01-05', '2027-01-19']);
  });

  await check('POST /admin/api/recurring returns 409 when skipConflicts is false or 0 slots available', async () => {
    const client = { id: 10, name: 'Arjan Kramer', email: 'arjan@example.nl', phone: '06 12345678' };
    responses = [[client]];
    validateOverride = async (input) => {
      if (input.date === '2027-01-12') throw new SchedulingError('Bezet', 409, 'OVERLAP');
    };

    const conflictRes = await recurringApi.POST(
      makeEvent('POST', {
        role: 'owner',
        body: {
          clientId: 10,
          serviceId: 1,
          staffId: 2,
          frequency: 'weekly',
          startDate: '2027-01-05',
          timeSlot: '10:00',
          occurrences: 2,
          dryRun: false,
          skipConflicts: false
        }
      })
    );
    assert.equal(conflictRes.status, 409);
    assert.equal(writes.length, 0);

    responses = [[client]];
    validateOverride = async () => {
      throw new SchedulingError('Gesloten', 409, 'CLOSED');
    };
    const noneRes = await recurringApi.POST(
      makeEvent('POST', {
        role: 'owner',
        body: {
          clientId: 10,
          serviceId: 1,
          staffId: 2,
          frequency: 'weekly',
          startDate: '2027-01-05',
          timeSlot: '10:00',
          occurrences: 2,
          dryRun: false,
          skipConflicts: true
        }
      })
    );
    assert.equal(noneRes.status, 409);
    assert.equal(writes.length, 0);
    assert.equal(sentConfirmations.length, 0);
    assert.equal(sentNotifications.length, 0);
  });

  await check('POST /admin/api/recurring blocks staff scheduling for another barber (403) and returns 400 on invalid date', async () => {
    const forbiddenRes = await recurringApi.POST(
      makeEvent('POST', {
        role: 'staff',
        userId: 2,
        body: {
          clientId: 10,
          serviceId: 1,
          staffId: 3,
          frequency: 'monthly',
          startDate: '2027-01-05',
          timeSlot: '10:00',
          occurrences: 4,
          dryRun: true
        }
      })
    );
    assert.equal(forbiddenRes.status, 403);

    responses = [[{ id: 10, name: 'Arjan', email: null, phone: null }]];
    const invalidDateRes = await recurringApi.POST(
      makeEvent('POST', {
        role: 'owner',
        body: {
          clientId: 10,
          serviceId: 1,
          staffId: 2,
          frequency: 'monthly',
          startDate: '2026-02-30',
          timeSlot: '10:00',
          occurrences: 4,
          dryRun: true
        }
      })
    );
    assert.equal(invalidDateRes.status, 400);
  });

  await check('GET /admin/api/recurring returns upcomingCount and nextDate', async () => {
    responses = [
      [
        {
          id: 12,
          clientId: 10,
          serviceId: 1,
          staffId: 2,
          frequency: 'monthly',
          timeSlot: '10:00:00',
          startDate: new Date('2027-01-04T00:00:00'),
          occurrences: 6,
          notes: null,
          isActive: true,
          createdAt: new Date('2026-12-04T12:00:00Z'),
          serviceName: 'Fade',
          barberName: 'Daan Vermeer'
        }
      ],
      [{ count: 5, nextDate: new Date('2027-02-04T00:00:00') }]
    ];

    const res = await recurringApi.GET(makeEvent('GET', { query: 'clientId=10', role: 'owner' }));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.series.length, 1);
    assert.equal(body.series[0].upcomingCount, 5);
    assert.equal(body.series[0].nextDate, '2027-02-04');
    assert.equal(body.series[0].timeSlot, '10:00');
  });

  await check('DELETE /admin/api/recurring deactivates series and cancels future confirmed appointments', async () => {
    responses = [[{ id: 12, clientId: 10, staffId: 2, isActive: true }]];
    updateAffectedRows = 4;

    const res = await recurringApi.DELETE(makeEvent('DELETE', { role: 'owner', body: { id: 12 } }));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.cancelledCount, 4);
    assert.equal(writes.length, 2);
    assert.equal(writes[0].table, recurringSeries);
    assert.deepEqual(writes[0].values, { isActive: false });
    assert.equal(writes[1].table, appointments);
    assert.deepEqual(writes[1].values, { status: 'cancelled' });
  });

  console.log(`${passed} recurring integration checks passed.`);
} finally {
  await server.close();
  delete (globalThis as any).__recurringTestDb;
  delete (globalThis as any).__recurringTestValidate;
  delete (globalThis as any).__recurringTestConfirmations;
  delete (globalThis as any).__recurringTestNotifications;
}
