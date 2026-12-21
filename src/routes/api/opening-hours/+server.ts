import { asc, sql } from 'drizzle-orm';
import { db } from '$lib/server/db/index';
import { openingHours, shopClosures } from '$lib/server/db/schema';
import { formatDateKey, formatTimeKey } from '$lib/server/scheduling';
import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';

export const GET: RequestHandler = async () => {
  const today = formatDateKey(new Date());
  const rawHours = await db.select().from(openingHours).orderBy(openingHours.dayOfWeek);
  const rawClosures = await db
    .select({
      id: shopClosures.id,
      startDate: shopClosures.startDate,
      endDate: shopClosures.endDate,
      startTime: shopClosures.startTime,
      endTime: shopClosures.endTime,
      reason: shopClosures.reason,
      showReason: shopClosures.showReason
    })
    .from(shopClosures)
    .where(sql`${shopClosures.endDate} >= ${today}`)
    .orderBy(asc(shopClosures.startDate), asc(shopClosures.startTime));

  return json({
    hours: rawHours,
    closures: rawClosures.map((c) => ({
      id: c.id,
      startDate: formatDateKey(c.startDate),
      endDate: formatDateKey(c.endDate),
      startTime: formatTimeKey(c.startTime),
      endTime: formatTimeKey(c.endTime),
      reason: c.showReason && c.reason ? c.reason : null
    }))
  });
};
