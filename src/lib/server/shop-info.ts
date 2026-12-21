import { asc, eq, sql } from 'drizzle-orm';
import { db } from '$lib/server/db/index';
import { openingHours, services, shopClosures } from '$lib/server/db/schema';
import { formatDateKey, formatTimeKey } from '$lib/server/scheduling';
import type { OpeningHourRow, ShopClosureRow } from '$lib/seo';

export async function getOpeningHoursAndClosures(): Promise<{
  hours: OpeningHourRow[];
  closures: ShopClosureRow[];
}> {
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

  return {
    hours: rawHours.map((h) => ({
      id: h.id,
      dayOfWeek: h.dayOfWeek,
      openTime: formatTimeKey(h.openTime) ?? String(h.openTime),
      closeTime: formatTimeKey(h.closeTime) ?? String(h.closeTime),
      isActive: Boolean(h.isActive)
    })),
    closures: rawClosures.map((c) => ({
      id: c.id,
      startDate: formatDateKey(c.startDate),
      endDate: formatDateKey(c.endDate),
      startTime: formatTimeKey(c.startTime),
      endTime: formatTimeKey(c.endTime),
      reason: c.showReason && c.reason ? c.reason : null
    }))
  };
}

export async function getActiveServices() {
  return db
    .select()
    .from(services)
    .where(eq(services.isActive, true))
    .orderBy(asc(services.displayOrder));
}
