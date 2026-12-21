import { redirect } from '@sveltejs/kit';
import { asc } from 'drizzle-orm';
import { db } from '$lib/server/db/index';
import { openingHours, shopClosures } from '$lib/server/db/schema';
import { formatDateKey, formatTimeKey } from '$lib/server/scheduling';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  if (!locals.user) {
    throw redirect(303, '/admin-login');
  }

  // Owners and managers can manage opening hours
  if (locals.user.role !== 'owner' && locals.user.role !== 'manager') {
    throw redirect(303, '/admin');
  }

  const hours = await db.select().from(openingHours).orderBy(openingHours.dayOfWeek);
  const closures = await db
    .select()
    .from(shopClosures)
    .orderBy(asc(shopClosures.startDate), asc(shopClosures.startTime));

  return {
    openingHours: hours,
    closures: closures.map((c) => ({
      id: c.id,
      startDate: formatDateKey(c.startDate),
      endDate: formatDateKey(c.endDate),
      startTime: formatTimeKey(c.startTime),
      endTime: formatTimeKey(c.endTime),
      reason: c.reason ?? null,
      showReason: Boolean(c.showReason),
      createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : c.createdAt
    }))
  };
};
