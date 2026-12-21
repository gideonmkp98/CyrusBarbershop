import { db } from '$lib/server/db/index';
import {
  appointments,
  appointmentAddOns,
  clients,
  openingHours,
  services,
  shopClosures,
  staffSchedules,
  staffTimeOff,
  users
} from '$lib/server/db/schema';
import { eq, desc, and, sql, isNull, inArray, isNotNull } from 'drizzle-orm';
import { appointmentStaffScope } from '$lib/server/appointment-scope';
import { formatDateKey, formatTimeKey } from '$lib/server/scheduling';
import type { PageServerLoad, Actions } from './$types';

const PAGE_SIZE = 50;

export const load: PageServerLoad = async ({ locals, url }) => {
  const staffScope = appointmentStaffScope(locals.user);

  // Haal de meest recente afspraken (pagina 1)
  let appointmentsQuery = db
    .select({
      id: appointments.id,
      date: appointments.date,
      timeSlot: appointments.timeSlot,
      clientId: appointments.clientId,
      clientName: sql<string>`COALESCE(${clients.name}, ${appointments.clientName})`,
      clientEmail: sql<string>`CASE WHEN ${clients.id} IS NOT NULL THEN COALESCE(${clients.email}, '') ELSE ${appointments.clientEmail} END`,
      clientPhone: sql<string | null>`CASE WHEN ${clients.id} IS NOT NULL THEN ${clients.phone} ELSE ${appointments.clientPhone} END`,
      clientNotes: clients.notes,
      serviceName: services.name,
      duration: services.duration,
      status: appointments.status,
      barberName: users.displayName,
      staffId: appointments.staffId,
      serviceId: appointments.serviceId
    })
    .from(appointments)
    .innerJoin(services, eq(appointments.serviceId, services.id))
    .leftJoin(users, eq(appointments.staffId, users.id))
    .leftJoin(clients, eq(appointments.clientId, clients.id))
    .$dynamic();

  if (staffScope) {
    appointmentsQuery = appointmentsQuery.where(staffScope);
  }

  const appointmentsResult = await appointmentsQuery
    .orderBy(desc(appointments.date))
    .limit(PAGE_SIZE + 1);

  // Check if there are more results
  let hasMore = false;
  let nextCursor: string | null = null;
  if (appointmentsResult.length > PAGE_SIZE) {
    hasMore = true;
    const lastItem = appointmentsResult.pop();
    nextCursor = lastItem ? String(lastItem.id) : null;
  }

  const addOnDurations = new Map<number, number>();
  if (appointmentsResult.length > 0) {
    const addOnRows = await db
      .select({
        appointmentId: appointmentAddOns.appointmentId,
        duration: appointmentAddOns.duration
      })
      .from(appointmentAddOns)
      .where(inArray(appointmentAddOns.appointmentId, appointmentsResult.map((a) => a.id)));
    for (const row of addOnRows) {
      addOnDurations.set(row.appointmentId, (addOnDurations.get(row.appointmentId) ?? 0) + row.duration);
    }
  }

  // Format dates to YYYY-MM-DD strings
  const formattedAppointments = appointmentsResult.map(apt => ({
    ...apt,
    duration: (apt.duration ?? 30) + (addOnDurations.get(apt.id) ?? 0),
    date: apt.date instanceof Date
      ? `${apt.date.getFullYear()}-${String(apt.date.getMonth() + 1).padStart(2, '0')}-${String(apt.date.getDate()).padStart(2, '0')}`
      : apt.date
  }));

  // Haal alle actieve services op (inclusief category zodat we behandelingen
  // en extras in het formulier kunnen scheiden)
  const allServices = await db
    .select({
      id: services.id,
      name: services.name,
      price: services.price,
      duration: services.duration,
      category: services.category
    })
    .from(services)
    .where(eq(services.isActive, true))
    .orderBy(services.displayOrder, services.name);

  // Haal alle barbers/staff op
  let staffQuery = db
    .select({
      id: users.id,
      displayName: users.displayName,
      email: users.email,
      role: users.role
    })
    .from(users)
    .$dynamic();

  staffQuery = staffQuery.where(
    locals.user?.role === 'staff'
      ? and(eq(users.isBarber, true), eq(users.id, locals.user.id), isNull(users.deletedAt))
      : and(eq(users.isBarber, true), isNull(users.deletedAt))
  );

  const allStaff = await staffQuery;

  const timeOffConditions: any[] = [eq(staffTimeOff.status, 'approved')];
  if (locals.user?.role === 'staff') timeOffConditions.push(eq(staffTimeOff.staffId, locals.user.id));
  const approvedTimeOff = await db
    .select({
      id: staffTimeOff.id,
      staffId: staffTimeOff.staffId,
      startDate: staffTimeOff.startDate,
      endDate: staffTimeOff.endDate,
      startTime: staffTimeOff.startTime,
      endTime: staffTimeOff.endTime,
      reason: staffTimeOff.reason,
      employeeName: users.displayName
    })
    .from(staffTimeOff)
    .innerJoin(users, eq(staffTimeOff.staffId, users.id))
    .where(and(...timeOffConditions));

  const activeOpeningHours = await db
    .select({
      dayOfWeek: openingHours.dayOfWeek,
      openTime: openingHours.openTime,
      closeTime: openingHours.closeTime
    })
    .from(openingHours)
    .where(eq(openingHours.isActive, true));

  const activeStaffSchedules = await db
    .select({
      staffId: staffSchedules.staffId,
      dayOfWeek: staffSchedules.dayOfWeek,
      openTime: staffSchedules.openTime,
      closeTime: staffSchedules.closeTime
    })
    .from(staffSchedules)
    .where(and(
      eq(staffSchedules.isActive, true),
      isNotNull(staffSchedules.openTime),
      isNotNull(staffSchedules.closeTime)
    ));

  const allShopClosures = await db
    .select({
      id: shopClosures.id,
      startDate: shopClosures.startDate,
      endDate: shopClosures.endDate,
      startTime: shopClosures.startTime,
      endTime: shopClosures.endTime,
      reason: shopClosures.reason
    })
    .from(shopClosures);

  const clientIdParam = url.searchParams.get('clientId');
  let preselectedClient: {
    id: number;
    name: string;
    email: string | null;
    phone: string | null;
    notes: string | null;
  } | null = null;
  if (clientIdParam && /^\d+$/.test(clientIdParam)) {
    const parsedClientId = Number.parseInt(clientIdParam, 10);
    if (parsedClientId > 0) {
      const clientRows = await db
        .select({
          id: clients.id,
          name: clients.name,
          email: clients.email,
          phone: clients.phone,
          notes: clients.notes
        })
        .from(clients)
        .where(eq(clients.id, parsedClientId))
        .limit(1);
      preselectedClient = clientRows[0] ?? null;
    }
  }

  return {
    appointments: formattedAppointments,
    services: allServices,
    staff: allStaff,
    preselectedClient,
    openingHours: activeOpeningHours.map((h) => ({
      dayOfWeek: h.dayOfWeek,
      openTime: formatTimeKey(h.openTime)!,
      closeTime: formatTimeKey(h.closeTime)!
    })),
    staffSchedules: activeStaffSchedules.map((s) => ({
      staffId: s.staffId,
      dayOfWeek: s.dayOfWeek,
      openTime: formatTimeKey(s.openTime)!,
      closeTime: formatTimeKey(s.closeTime)!
    })),
    shopClosures: allShopClosures.map((c) => ({
      id: c.id,
      startDate: formatDateKey(c.startDate),
      endDate: formatDateKey(c.endDate),
      startTime: formatTimeKey(c.startTime),
      endTime: formatTimeKey(c.endTime),
      reason: c.reason ?? null
    })),
    timeOff: approvedTimeOff.map((entry) => ({
      ...entry,
      startDate: entry.startDate instanceof Date ? `${entry.startDate.getFullYear()}-${String(entry.startDate.getMonth() + 1).padStart(2, '0')}-${String(entry.startDate.getDate()).padStart(2, '0')}` : entry.startDate,
      endDate: entry.endDate instanceof Date ? `${entry.endDate.getFullYear()}-${String(entry.endDate.getMonth() + 1).padStart(2, '0')}-${String(entry.endDate.getDate()).padStart(2, '0')}` : entry.endDate,
      startTime: formatTimeKey(entry.startTime),
      endTime: formatTimeKey(entry.endTime)
    })),
    nextCursor,
    hasMore
  };
};

export const actions: Actions = {
  default: async ({ request, locals }) => {
    // Auth gate: form actions are POST endpoints reachable directly,
    // so the +layout.server.ts redirect does NOT protect this handler.
    if (!locals.user) {
      return new Response(JSON.stringify({ error: 'Niet ingelogd' }), { status: 401 });
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return new Response(JSON.stringify({ error: 'Ongeldige aanvraag' }), { status: 400 });
    }

    const { id, status } = body;

    if (!id || !['completed', 'cancelled', 'no_show'].includes(status)) {
      return new Response(JSON.stringify({ error: 'Ongeldige aanvraag' }), { status: 400 });
    }

    const appointmentId = parseInt(String(id), 10);
    if (!appointmentId) {
      return new Response(JSON.stringify({ error: 'Ongeldig ID' }), { status: 400 });
    }

    // Staff may only modify appointments assigned to themselves.
    const target = await db
      .select({ staffId: appointments.staffId })
      .from(appointments)
      .where(eq(appointments.id, appointmentId))
      .limit(1);

    if (target.length === 0) {
      return new Response(JSON.stringify({ error: 'Afspraak niet gevonden' }), { status: 404 });
    }

    if (locals.user.role === 'staff' && target[0].staffId !== locals.user.id) {
      return new Response(JSON.stringify({ error: 'Geen toegang tot deze afspraak' }), { status: 403 });
    }

    await db.update(appointments).set({ status }).where(eq(appointments.id, appointmentId));
    return new Response(JSON.stringify({ success: true }));
  }
};
