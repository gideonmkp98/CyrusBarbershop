import { json } from '@sveltejs/kit';
import { asc, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { shopClosures } from '$lib/server/db/schema';
import {
  findShopClosureConflicts,
  formatDateKey,
  formatTimeKey,
  SchedulingError,
  validateTimeOffRange
} from '$lib/server/scheduling';
import { shopClosureCreateSchema, shopClosureUpdateSchema } from '$lib/utils/validation';
import type { RequestHandler } from './$types';

const canManage = (role: NonNullable<App.Locals['user']>['role']) =>
  role === 'owner' || role === 'manager';

function serializeClosure(row: any) {
  return {
    id: row.id,
    startDate: formatDateKey(row.startDate),
    endDate: formatDateKey(row.endDate),
    startTime: formatTimeKey(row.startTime),
    endTime: formatTimeKey(row.endTime),
    reason: row.reason ?? null,
    showReason: Boolean(row.showReason),
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt
  };
}

export const GET: RequestHandler = async ({ locals }) => {
  if (!locals.user) return json({ error: 'Niet ingelogd' }, { status: 401 });
  if (!canManage(locals.user.role)) return json({ error: 'Geen toegang' }, { status: 403 });

  const rows = await db
    .select()
    .from(shopClosures)
    .orderBy(asc(shopClosures.startDate), asc(shopClosures.startTime));

  return json({ closures: rows.map(serializeClosure) });
};

export const POST: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) return json({ error: 'Niet ingelogd' }, { status: 401 });
  if (!canManage(locals.user.role)) return json({ error: 'Geen toegang' }, { status: 403 });

  try {
    const parsed = shopClosureCreateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return json({ error: parsed.error.issues[0]?.message || 'Ongeldige invoer' }, { status: 400 });
    }

    const body = parsed.data;
    const startTime = body.startTime || null;
    const endTime = body.endTime || null;
    validateTimeOffRange(body.startDate, body.endDate, startTime, endTime);

    const conflicts = await findShopClosureConflicts(body.startDate, body.endDate, {
      startTime,
      endTime
    });

    if (conflicts.length > 0 && !body.confirmConflicts) {
      return json({
        error: 'Deze periode bevat bestaande afspraken',
        requiresConfirmation: true,
        conflicts
      }, { status: 409 });
    }

    const result = await db.insert(shopClosures).values({
      startDate: new Date(`${body.startDate}T00:00:00`),
      endDate: new Date(`${body.endDate}T00:00:00`),
      startTime: startTime ? `${startTime}:00` : null,
      endTime: endTime ? `${endTime}:00` : null,
      reason: body.reason || null,
      showReason: Boolean(body.reason) && body.showReason,
      createdBy: locals.user.id
    });

    const created = await db
      .select()
      .from(shopClosures)
      .where(eq(shopClosures.id, result[0].insertId))
      .limit(1);

    return json({ closure: serializeClosure(created[0]), conflicts }, { status: 201 });
  } catch (error) {
    if (error instanceof SchedulingError) {
      return json({ error: error.message }, { status: error.status });
    }
    console.error('[shop-closures] create failed:', error);
    return json({ error: 'Sluiting kon niet worden opgeslagen' }, { status: 500 });
  }
};

export const PATCH: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) return json({ error: 'Niet ingelogd' }, { status: 401 });
  if (!canManage(locals.user.role)) return json({ error: 'Geen toegang' }, { status: 403 });

  try {
    const parsed = shopClosureUpdateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return json({ error: parsed.error.issues[0]?.message || 'Ongeldige invoer' }, { status: 400 });
    }

    const { id, showReason } = parsed.data;
    const existing = await db
      .select({ id: shopClosures.id })
      .from(shopClosures)
      .where(eq(shopClosures.id, id))
      .limit(1);

    if (!existing[0]) {
      return json({ error: 'Afwijkende openingstijd niet gevonden' }, { status: 404 });
    }

    await db
      .update(shopClosures)
      .set({ showReason })
      .where(eq(shopClosures.id, id));

    const updated = await db
      .select()
      .from(shopClosures)
      .where(eq(shopClosures.id, id))
      .limit(1);

    return json({ closure: serializeClosure(updated[0]) });
  } catch (error) {
    console.error('[shop-closures] update failed:', error);
    return json({ error: 'Wijzigen mislukt' }, { status: 500 });
  }
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) return json({ error: 'Niet ingelogd' }, { status: 401 });
  if (!canManage(locals.user.role)) return json({ error: 'Geen toegang' }, { status: 403 });

  const id = Number((await request.json()).id);
  if (!Number.isInteger(id) || id <= 0) {
    return json({ error: 'Ongeldig ID' }, { status: 400 });
  }

  const existing = await db
    .select({ id: shopClosures.id })
    .from(shopClosures)
    .where(eq(shopClosures.id, id))
    .limit(1);
  if (!existing[0]) {
    return json({ error: 'Sluiting niet gevonden' }, { status: 404 });
  }

  await db.delete(shopClosures).where(eq(shopClosures.id, id));
  return json({ success: true });
};
