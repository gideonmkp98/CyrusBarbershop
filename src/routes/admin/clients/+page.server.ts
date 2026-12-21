import { and, asc, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { openingHours, services, staffSchedules, users } from '$lib/server/db/schema';
import { listClientsWithStats } from '$lib/server/clients';
import { formatTimeKey } from '$lib/server/scheduling';
import { parseClientsPageSize, parsePositivePage } from '$lib/utils/pagination';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
  const query = url.searchParams.get('q')?.trim() ?? '';
  const pageSize = parseClientsPageSize(url.searchParams.get('limit'));
  let page = parsePositivePage(url.searchParams.get('page'));

  let result = await listClientsWithStats(db, locals.user, {
    query,
    limit: pageSize,
    offset: (page - 1) * pageSize
  });

  if (page > 1 && result.clients.length === 0 && result.total > 0) {
    page = Math.max(1, Math.ceil(result.total / pageSize));
    result = await listClientsWithStats(db, locals.user, {
      query,
      limit: pageSize,
      offset: (page - 1) * pageSize
    });
  }

  const staffCondition =
    locals.user?.role === 'staff'
      ? and(eq(users.isBarber, true), eq(users.isActive, true), eq(users.id, locals.user.id), isNull(users.deletedAt))
      : and(eq(users.isBarber, true), eq(users.isActive, true), isNull(users.deletedAt));

  const [activeServices, activeStaff, activeOpeningHours, activeStaffSchedules] = await Promise.all([
    db
      .select({
        id: services.id,
        name: services.name,
        price: services.price,
        duration: services.duration,
        category: services.category
      })
      .from(services)
      .where(and(eq(services.isActive, true), ne(services.category, 'extra')))
      .orderBy(asc(services.displayOrder), asc(services.name)),
    db
      .select({
        id: users.id,
        displayName: users.displayName,
        role: users.role
      })
      .from(users)
      .where(staffCondition)
      .orderBy(asc(users.displayName)),
    db
      .select({
        dayOfWeek: openingHours.dayOfWeek,
        openTime: openingHours.openTime,
        closeTime: openingHours.closeTime
      })
      .from(openingHours)
      .where(eq(openingHours.isActive, true)),
    db
      .select({
        staffId: staffSchedules.staffId,
        dayOfWeek: staffSchedules.dayOfWeek,
        openTime: staffSchedules.openTime,
        closeTime: staffSchedules.closeTime
      })
      .from(staffSchedules)
      .where(
        and(
          eq(staffSchedules.isActive, true),
          isNotNull(staffSchedules.openTime),
          isNotNull(staffSchedules.closeTime)
        )
      )
  ]);

  const clientIdParam = url.searchParams.get('clientId');
  const initialClientId =
    clientIdParam && /^\d+$/.test(clientIdParam) && Number.parseInt(clientIdParam, 10) > 0
      ? Number.parseInt(clientIdParam, 10)
      : null;

  return {
    clients: result.clients,
    total: result.total,
    page,
    pageSize,
    query,
    canManageClients: locals.user?.role === 'owner' || locals.user?.role === 'manager',
    initialClientId,
    services: activeServices,
    staff: activeStaff,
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
    }))
  };
};
