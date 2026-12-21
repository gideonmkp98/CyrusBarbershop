import { and, asc, desc, eq, inArray, like, ne, or, sql } from 'drizzle-orm';
import { appointments, clients, services, users } from './db/schema';
import { appointmentStaffScope } from './appointment-scope';
import { DEFAULT_CLIENTS_PAGE_SIZE } from '../utils/pagination';

export class ClientError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'ClientError';
    this.status = status;
    this.code = code;
  }
}

export type ClientRecord = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  normalizedPhone: string | null;
  notes: string | null;
  createdAt?: Date;
  updatedAt?: Date;
};

export type ResolveClientInput = {
  clientId?: number | null;
  clientName: string;
  clientEmail?: string | null;
  clientPhone?: string | null;
};

export type ResolvedClient = {
  clientId: number | null;
  clientName: string;
  clientEmail: string;
  clientPhone: string | null;
  clientNotes?: string | null;
};

export type ClientMutationInput = {
  name: string;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
};

export function normalizeEmail(email?: string | null): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  let cleaned = phone.trim().replace(/[\s\-()./]+/g, '');
  if (!cleaned) return null;

  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  }

  if (cleaned.startsWith('+')) {
    cleaned = '+' + cleaned.slice(1).replace(/\D/g, '');
  } else {
    cleaned = cleaned.replace(/\D/g, '');
  }

  // Normalize Dutch +31(0)... numbers to +31...
  const nlZeroPrefixed = cleaned.match(/^\+310([1-9]\d{8})$/);
  if (nlZeroPrefixed) {
    cleaned = `+31${nlZeroPrefixed[1]}`;
  }

  // Normalize 10-digit Dutch local numbers (e.g. 0612345678, 0201234567) to +31...
  const nlLocal = cleaned.match(/^0([1-9]\d{8})$/);
  if (nlLocal) {
    cleaned = `+31${nlLocal[1]}`;
  }

  const digitCount = cleaned.replace(/\D/g, '').length;
  if (digitCount < 6 || cleaned.length > 20) {
    return null;
  }

  return cleaned;
}

export function escapeLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, '\\$&');
}

export function buildPhoneSearchFragment(query: string): string | null {
  let digits = query.replace(/\D/g, '');
  if (digits.length < 3) return null;

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('310') && digits.length >= 4) {
    digits = '31' + digits.slice(3);
  } else if (digits.startsWith('0')) {
    digits = '31' + digits.slice(1);
  }

  return digits.length >= 3 ? digits : null;
}

function cleanDisplayPhone(phone?: string | null): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function cleanNotes(notes?: string | null): string | null {
  if (!notes) return null;
  const trimmed = notes.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isDuplicateEntryError(error: any): boolean {
  return (
    error?.code === 'ER_DUP_ENTRY' ||
    error?.errno === 1062 ||
    error?.cause?.code === 'ER_DUP_ENTRY' ||
    error?.cause?.errno === 1062
  );
}

const clientSelectFields = {
  id: clients.id,
  name: clients.name,
  email: clients.email,
  phone: clients.phone,
  normalizedPhone: clients.normalizedPhone,
  notes: clients.notes
};

async function findClientByEmail(tx: any, email: string): Promise<ClientRecord | null> {
  const rows = await tx.select(clientSelectFields).from(clients).where(eq(clients.email, email)).limit(1);
  return rows[0] ?? null;
}

async function findClientByNormalizedPhone(tx: any, normalizedPhone: string): Promise<ClientRecord | null> {
  const rows = await tx
    .select(clientSelectFields)
    .from(clients)
    .where(eq(clients.normalizedPhone, normalizedPhone))
    .limit(1);
  return rows[0] ?? null;
}

async function enrichEmptyContactFields(
  tx: any,
  existing: ClientRecord,
  candidate: { email: string | null; phone: string | null; normalizedPhone: string | null }
): Promise<ClientRecord> {
  const updates: Partial<{ email: string; phone: string; normalizedPhone: string }> = {};

  if (!existing.email && candidate.email) {
    const emailOwner = await findClientByEmail(tx, candidate.email);
    if (!emailOwner) {
      updates.email = candidate.email;
    }
  }

  if (!existing.normalizedPhone && candidate.normalizedPhone && candidate.phone) {
    const phoneOwner = await findClientByNormalizedPhone(tx, candidate.normalizedPhone);
    if (!phoneOwner) {
      updates.phone = candidate.phone;
      updates.normalizedPhone = candidate.normalizedPhone;
    }
  }

  if (Object.keys(updates).length === 0) {
    return existing;
  }

  try {
    await tx.update(clients).set(updates).where(eq(clients.id, existing.id));
    return { ...existing, ...updates };
  } catch (error) {
    if (isDuplicateEntryError(error)) {
      return existing;
    }
    throw error;
  }
}

export async function resolveOrCreateClientForAppointment(
  tx: any,
  input: ResolveClientInput
): Promise<ResolvedClient> {
  const name = input.clientName.trim();
  const email = normalizeEmail(input.clientEmail);
  const phone = cleanDisplayPhone(input.clientPhone);
  const normalizedPhone = normalizePhone(phone);

  if (input.clientId !== undefined && input.clientId !== null) {
    const rows = await tx
      .select(clientSelectFields)
      .from(clients)
      .where(eq(clients.id, input.clientId))
      .limit(1);
    const existing: ClientRecord | undefined = rows[0];
    if (!existing) {
      throw new ClientError('Geselecteerde klant niet gevonden', 404, 'CLIENT_NOT_FOUND');
    }

    const enriched = await enrichEmptyContactFields(tx, existing, { email, phone, normalizedPhone });
    return {
      clientId: enriched.id,
      clientName: name || enriched.name,
      clientEmail: email || enriched.email || '',
      clientPhone: phone || enriched.phone || null,
      clientNotes: enriched.notes ?? null
    };
  }

  let matched: ClientRecord | null = null;
  if (email) {
    matched = await findClientByEmail(tx, email);
  }
  if (!matched && normalizedPhone) {
    matched = await findClientByNormalizedPhone(tx, normalizedPhone);
  }

  if (matched) {
    const enriched = await enrichEmptyContactFields(tx, matched, { email, phone, normalizedPhone });
    return {
      clientId: enriched.id,
      clientName: name,
      clientEmail: email || enriched.email || '',
      clientPhone: phone || enriched.phone || null,
      clientNotes: enriched.notes ?? null
    };
  }

  // Walk-in without email or valid phone: preserve snapshot fields without polluting the directory.
  if (!email && !normalizedPhone) {
    return {
      clientId: null,
      clientName: name,
      clientEmail: '',
      clientPhone: phone,
      clientNotes: null
    };
  }

  try {
    const insertResult = await tx.insert(clients).values({
      name,
      email,
      phone,
      normalizedPhone
    });
    const insertedId = insertResult?.[0]?.insertId;
    return {
      clientId: typeof insertedId === 'number' && insertedId > 0 ? insertedId : null,
      clientName: name,
      clientEmail: email || '',
      clientPhone: phone,
      clientNotes: null
    };
  } catch (error) {
    if (!isDuplicateEntryError(error)) {
      throw error;
    }

    let winner: ClientRecord | null = null;
    if (email) winner = await findClientByEmail(tx, email);
    if (!winner && normalizedPhone) winner = await findClientByNormalizedPhone(tx, normalizedPhone);
    if (!winner) throw error;

    const enriched = await enrichEmptyContactFields(tx, winner, { email, phone, normalizedPhone });
    return {
      clientId: enriched.id,
      clientName: name,
      clientEmail: email || enriched.email || '',
      clientPhone: phone || enriched.phone || null,
      clientNotes: enriched.notes ?? null
    };
  }
}

export async function createClient(database: any, input: ClientMutationInput): Promise<ClientRecord> {
  const name = input.name.trim();
  const email = normalizeEmail(input.email);
  const phone = cleanDisplayPhone(input.phone);
  const normalizedPhone = normalizePhone(phone);
  const notes = cleanNotes(input.notes);

  if (phone && !normalizedPhone) {
    throw new ClientError('Ongeldig telefoonnummer', 400, 'INVALID_PHONE');
  }

  if (email) {
    const existingEmail = await findClientByEmail(database, email);
    if (existingEmail) {
      throw new ClientError('Er bestaat al een klant met dit e-mailadres', 409, 'DUPLICATE_EMAIL');
    }
  }

  if (normalizedPhone) {
    const existingPhone = await findClientByNormalizedPhone(database, normalizedPhone);
    if (existingPhone) {
      throw new ClientError('Er bestaat al een klant met dit telefoonnummer', 409, 'DUPLICATE_PHONE');
    }
  }

  try {
    const result = await database.insert(clients).values({
      name,
      email,
      phone,
      normalizedPhone,
      notes
    });
    const id = result?.[0]?.insertId;
    return {
      id,
      name,
      email,
      phone,
      normalizedPhone,
      notes
    };
  } catch (error) {
    if (isDuplicateEntryError(error)) {
      throw new ClientError(
        'Er bestaat al een klant met dit e-mailadres of telefoonnummer',
        409,
        'DUPLICATE_CLIENT'
      );
    }
    throw error;
  }
}

export async function updateClient(
  database: any,
  id: number,
  input: ClientMutationInput
): Promise<ClientRecord> {
  const existingRows = await database
    .select(clientSelectFields)
    .from(clients)
    .where(eq(clients.id, id))
    .limit(1);
  if (!existingRows[0]) {
    throw new ClientError('Klant niet gevonden', 404, 'CLIENT_NOT_FOUND');
  }

  const name = input.name.trim();
  const email = normalizeEmail(input.email);
  const phone = cleanDisplayPhone(input.phone);
  const normalizedPhone = normalizePhone(phone);
  const notes = cleanNotes(input.notes);

  if (phone && !normalizedPhone) {
    throw new ClientError('Ongeldig telefoonnummer', 400, 'INVALID_PHONE');
  }

  if (email) {
    const duplicateEmail = await database
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.email, email), ne(clients.id, id)))
      .limit(1);
    if (duplicateEmail[0]) {
      throw new ClientError('Er bestaat al een klant met dit e-mailadres', 409, 'DUPLICATE_EMAIL');
    }
  }

  if (normalizedPhone) {
    const duplicatePhone = await database
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.normalizedPhone, normalizedPhone), ne(clients.id, id)))
      .limit(1);
    if (duplicatePhone[0]) {
      throw new ClientError('Er bestaat al een klant met dit telefoonnummer', 409, 'DUPLICATE_PHONE');
    }
  }

  try {
    await database
      .update(clients)
      .set({
        name,
        email,
        phone,
        normalizedPhone,
        notes
      })
      .where(eq(clients.id, id));

    return {
      id,
      name,
      email,
      phone,
      normalizedPhone,
      notes
    };
  } catch (error) {
    if (isDuplicateEntryError(error)) {
      throw new ClientError(
        'Er bestaat al een klant met dit e-mailadres of telefoonnummer',
        409,
        'DUPLICATE_CLIENT'
      );
    }
    throw error;
  }
}

export async function deleteClient(database: any, id: number): Promise<void> {
  const existingRows = await database
    .select({ id: clients.id })
    .from(clients)
    .where(eq(clients.id, id))
    .limit(1);
  if (!existingRows[0]) {
    throw new ClientError('Klant niet gevonden', 404, 'CLIENT_NOT_FOUND');
  }

  await database.delete(clients).where(eq(clients.id, id));
}

function formatDateValue(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }
  return String(value);
}

export function buildClientSearchWhere(query: string) {
  const trimmed = query.trim();
  if (!trimmed) return undefined;

  const escaped = `%${escapeLikePattern(trimmed)}%`;
  const conditions: any[] = [
    like(clients.name, escaped),
    like(clients.email, escaped),
    like(clients.phone, escaped)
  ];

  const phoneFragment = buildPhoneSearchFragment(trimmed);
  if (phoneFragment) {
    conditions.push(like(clients.normalizedPhone, `%${escapeLikePattern(phoneFragment)}%`));
  }

  return or(...conditions);
}

export async function searchClientsAutocomplete(database: any, query: string, limit = 8) {
  const whereClause = buildClientSearchWhere(query);
  let q = database
    .select({
      id: clients.id,
      name: clients.name,
      email: clients.email,
      phone: clients.phone,
      notes: clients.notes
    })
    .from(clients);

  if (whereClause) {
    q = q.where(whereClause);
  }

  return q.orderBy(desc(clients.updatedAt), asc(clients.name)).limit(limit);
}

type ScopeUser = Parameters<typeof appointmentStaffScope>[0];

export async function listClientsWithStats(
  database: any,
  user: ScopeUser,
  options: { query?: string; limit?: number; offset?: number } = {}
) {
  const limit = options.limit ?? DEFAULT_CLIENTS_PAGE_SIZE;
  const offset = options.offset ?? 0;
  const whereClause = buildClientSearchWhere(options.query ?? '');

  let rowsQuery = database
    .select({
      id: clients.id,
      name: clients.name,
      email: clients.email,
      phone: clients.phone,
      normalizedPhone: clients.normalizedPhone,
      notes: clients.notes,
      createdAt: clients.createdAt,
      updatedAt: clients.updatedAt
    })
    .from(clients);

  if (whereClause) {
    rowsQuery = rowsQuery.where(whereClause);
  }

  const rows: ClientRecord[] = await rowsQuery
    .orderBy(desc(clients.updatedAt), asc(clients.name), asc(clients.id))
    .limit(limit)
    .offset(offset);

  let countQuery = database.select({ count: sql<number>`COUNT(*)` }).from(clients);
  if (whereClause) {
    countQuery = countQuery.where(whereClause);
  }
  const countRows = await countQuery;
  const total = Number(countRows[0]?.count ?? 0);

  const statsMap = new Map<number, { appointmentCount: number; lastAppointmentDate: string | null }>();
  if (rows.length > 0) {
    const clientIds = rows.map((row) => row.id);
    const staffScope = appointmentStaffScope(user);
    const statsWhere = staffScope
      ? and(inArray(appointments.clientId, clientIds), staffScope)
      : inArray(appointments.clientId, clientIds);

    const statsRows = await database
      .select({
        clientId: appointments.clientId,
        appointmentCount: sql<number>`COUNT(*)`,
        lastAppointmentDate: sql<string | Date | null>`MAX(${appointments.date})`
      })
      .from(appointments)
      .where(statsWhere)
      .groupBy(appointments.clientId);

    for (const stat of statsRows) {
      if (stat.clientId != null) {
        statsMap.set(stat.clientId, {
          appointmentCount: Number(stat.appointmentCount ?? 0),
          lastAppointmentDate: formatDateValue(stat.lastAppointmentDate)
        });
      }
    }
  }

  return {
    clients: rows.map((row) => {
      const stat = statsMap.get(row.id);
      return {
        ...row,
        appointmentCount: stat?.appointmentCount ?? 0,
        lastAppointmentDate: stat?.lastAppointmentDate ?? null
      };
    }),
    total,
    limit,
    offset,
    hasMore: offset + rows.length < total
  };
}

export async function getClientDetail(database: any, user: ScopeUser, clientId: number) {
  const clientRows = await database
    .select({
      id: clients.id,
      name: clients.name,
      email: clients.email,
      phone: clients.phone,
      normalizedPhone: clients.normalizedPhone,
      notes: clients.notes,
      createdAt: clients.createdAt,
      updatedAt: clients.updatedAt
    })
    .from(clients)
    .where(eq(clients.id, clientId))
    .limit(1);

  const client: ClientRecord | undefined = clientRows[0];
  if (!client) {
    throw new ClientError('Klant niet gevonden', 404, 'CLIENT_NOT_FOUND');
  }

  const staffScope = appointmentStaffScope(user);
  const apptWhere = staffScope
    ? and(eq(appointments.clientId, clientId), staffScope)
    : eq(appointments.clientId, clientId);

  const apptRows = await database
    .select({
      id: appointments.id,
      date: appointments.date,
      timeSlot: appointments.timeSlot,
      status: appointments.status,
      notes: appointments.notes,
      serviceId: appointments.serviceId,
      serviceName: services.name,
      duration: services.duration,
      staffId: appointments.staffId,
      barberName: users.displayName,
      recurringSeriesId: appointments.recurringSeriesId
    })
    .from(appointments)
    .innerJoin(services, eq(appointments.serviceId, services.id))
    .leftJoin(users, eq(appointments.staffId, users.id))
    .where(apptWhere)
    .orderBy(desc(appointments.date), desc(appointments.timeSlot));

  const formattedAppointments = apptRows.map((apt: any) => ({
    ...apt,
    date: formatDateValue(apt.date) ?? ''
  }));

  let completedCount = 0;
  let noShowCount = 0;
  for (const apt of formattedAppointments) {
    if (apt.status === 'completed') completedCount++;
    else if (apt.status === 'no_show') noShowCount++;
  }

  return {
    client,
    appointments: formattedAppointments,
    stats: {
      totalAppointments: formattedAppointments.length,
      completedCount,
      noShowCount,
      lastAppointmentDate: formattedAppointments[0]?.date ?? null
    }
  };
}
