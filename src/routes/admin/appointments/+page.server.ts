import { formatDateKey, formatTimeKey } from '$lib/server/scheduling';
import { db } from '$lib/server/db/index';
import { appointments, services, shopClosures, staffTimeOff, users } from '$lib/server/db/schema';
import { eq, desc, and, sql, isNull } from 'drizzle-orm';
import { appointmentStaffScope } from '$lib/server/appointment-scope';
import type { PageServerLoad, Actions } from './$types';

const PAGE_SIZE = 50;

export const load: PageServerLoad = async ({ locals }) => {
  const staffScope = appointmentStaffScope(locals.user);

  // Haal de meest recente afspraken (pagina 1)
  let appointmentsQuery = db
    .select({
      id: appointments.id,
      date: appointments.date,
      timeSlot: appointments.timeSlot,
      clientName: appointments.clientName,
      clientEmail: appointments.clientEmail,
      clientPhone: appointments.clientPhone,
      serviceName: services.name,
      status: appointments.status,
      barberName: users.displayName,
      staffId: appointments.staffId,
      serviceId: appointments.serviceId
    })
    .from(appointments)
    .innerJoin(services, eq(appointments.serviceId, services.id))
    .leftJoin(users, eq(appointments.staffId, users.id))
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

  // Format dates to YYYY-MM-DD strings
  const formattedAppointments = appointmentsResult.map(apt => ({
    ...apt,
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
      reason: staffTimeOff.reason,
      employeeName: users.displayName
    })
    .from(staffTimeOff)
    .innerJoin(users, eq(staffTimeOff.staffId, users.id))
    .where(and(...timeOffConditions));

  const closures = await db.select().from(shopClosures).orderBy(shopClosures.startDate, shopClosures.startTime);
  return {
    closures: closures.map((c) => ({
      id: c.id,
      startDate: formatDateKey(c.startDate),
      endDate: formatDateKey(c.endDate),
      startTime: formatTimeKey(c.startTime),
      endTime: formatTimeKey(c.endTime)
    })),
    appointments: formattedAppointments,
    services: allServices,
    staff: allStaff,
    timeOff: approvedTimeOff.map((entry) => ({
      ...entry,
      startDate: entry.startDate instanceof Date ? `${entry.startDate.getFullYear()}-${String(entry.startDate.getMonth() + 1).padStart(2, '0')}-${String(entry.startDate.getDate()).padStart(2, '0')}` : entry.startDate,
      endDate: entry.endDate instanceof Date ? `${entry.endDate.getFullYear()}-${String(entry.endDate.getMonth() + 1).padStart(2, '0')}-${String(entry.endDate.getDate()).padStart(2, '0')}` : entry.endDate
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
