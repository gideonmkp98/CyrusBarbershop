import { json } from '@sveltejs/kit';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { appointments, clients, recurringSeries, services, users } from '$lib/server/db/schema';
import { evaluateRecurringOccurrences } from '$lib/server/recurring';
import { formatDateKey, formatTimeKey, SchedulingError } from '$lib/server/scheduling';
import { sendBookingConfirmation } from '$lib/server/mail/sendBookingConfirmation';
import { sendBookingNotification } from '$lib/server/mail/sendBookingNotification';
import { PUBLIC_SITE_URL } from '$env/static/public';
import { RECURRING_FREQUENCY_LABELS } from '$lib/utils/recurring';
import { recurringCreateSchema } from '$lib/utils/validation';
import type { RequestHandler } from './$types';

function parsePositiveId(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value > 0 ? value : null;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return parsed > 0 ? parsed : null;
  }
  return null;
}

export const GET: RequestHandler = async ({ url, locals }) => {
  if (!locals.user) return json({ error: 'Niet ingelogd' }, { status: 401 });

  const clientId = parsePositiveId(url.searchParams.get('clientId'));
  if (!clientId) return json({ error: 'Ongeldig klant-ID' }, { status: 400 });

  const today = formatDateKey(new Date());
  const conditions: any[] = [eq(recurringSeries.clientId, clientId)];
  if (locals.user.role === 'staff') {
    conditions.push(eq(recurringSeries.staffId, locals.user.id));
  }

  const rows = await db
    .select({
      id: recurringSeries.id,
      clientId: recurringSeries.clientId,
      serviceId: recurringSeries.serviceId,
      staffId: recurringSeries.staffId,
      frequency: recurringSeries.frequency,
      timeSlot: recurringSeries.timeSlot,
      startDate: recurringSeries.startDate,
      occurrences: recurringSeries.occurrences,
      notes: recurringSeries.notes,
      isActive: recurringSeries.isActive,
      createdAt: recurringSeries.createdAt,
      serviceName: services.name,
      barberName: users.displayName
    })
    .from(recurringSeries)
    .innerJoin(services, eq(recurringSeries.serviceId, services.id))
    .innerJoin(users, eq(recurringSeries.staffId, users.id))
    .where(and(...conditions))
    .orderBy(desc(recurringSeries.createdAt));

  const enriched = await Promise.all(
    rows.map(async (row) => {
      const upcoming = await db
        .select({
          count: sql<number>`COUNT(*)`,
          nextDate: sql<string | Date | null>`MIN(${appointments.date})`
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.recurringSeriesId, row.id),
            eq(appointments.status, 'confirmed'),
            sql`${appointments.date} >= ${today}`
          )
        );
      return {
        ...row,
        startDate: formatDateKey(row.startDate),
        timeSlot: formatTimeKey(row.timeSlot) ?? row.timeSlot.slice(0, 5),
        createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
        upcomingCount: Number(upcoming[0]?.count ?? 0),
        nextDate: upcoming[0]?.nextDate ? formatDateKey(upcoming[0].nextDate) : null
      };
    })
  );

  return json({ series: enriched });
};

export const POST: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) return json({ error: 'Niet ingelogd' }, { status: 401 });

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return json({ error: 'Ongeldige aanvraag' }, { status: 400 });
  }

  const parsed = recurringCreateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message || 'Ongeldige invoer' }, { status: 400 });
  }

  const body = parsed.data;
  if (locals.user.role === 'staff' && body.staffId !== locals.user.id) {
    return json({ error: 'Je kunt alleen reeksen voor jezelf inplannen' }, { status: 403 });
  }

  try {
    const clientRows = await db
      .select({
        id: clients.id,
        name: clients.name,
        email: clients.email,
        phone: clients.phone
      })
      .from(clients)
      .where(eq(clients.id, body.clientId))
      .limit(1);

    const client = clientRows[0];
    if (!client) {
      return json({ error: 'Klant niet gevonden' }, { status: 404 });
    }

    if (body.dryRun) {
      const occurrences = await evaluateRecurringOccurrences(db, {
        serviceId: body.serviceId,
        staffId: body.staffId,
        startDate: body.startDate,
        timeSlot: body.timeSlot,
        frequency: body.frequency,
        occurrences: body.occurrences
      });
      const availableCount = occurrences.filter((o) => o.available).length;
      const conflictCount = occurrences.length - availableCount;
      return json({ occurrences, availableCount, conflictCount });
    }

    const txResult = await db.transaction(async (tx) => {
      const occurrences = await evaluateRecurringOccurrences(tx, {
        serviceId: body.serviceId,
        staffId: body.staffId,
        startDate: body.startDate,
        timeSlot: body.timeSlot,
        frequency: body.frequency,
        occurrences: body.occurrences
      });

      const availableDates = occurrences.filter((o) => o.available);
      const availableCount = availableDates.length;
      const conflictCount = occurrences.length - availableCount;

      if (availableCount === 0) {
        return {
          conflict: 'none_available' as const,
          occurrences,
          availableCount,
          conflictCount
        };
      }

      if (conflictCount > 0 && !body.skipConflicts) {
        return {
          conflict: 'has_conflicts' as const,
          occurrences,
          availableCount,
          conflictCount
        };
      }

      const insertedSeries = await tx.insert(recurringSeries).values({
        clientId: client.id,
        serviceId: body.serviceId,
        staffId: body.staffId,
        frequency: body.frequency,
        timeSlot: body.timeSlot,
        startDate: new Date(`${body.startDate}T00:00:00`),
        occurrences: body.occurrences,
        notes: body.notes || null,
        isActive: true,
        createdBy: locals.user!.id
      });

      const seriesId = insertedSeries[0].insertId;

      await tx.insert(appointments).values(
        availableDates.map((item) => ({
          serviceId: body.serviceId,
          staffId: body.staffId,
          clientId: client.id,
          recurringSeriesId: seriesId,
          date: new Date(`${item.date}T00:00:00`),
          timeSlot: body.timeSlot,
          clientName: client.name,
          clientEmail: client.email ?? '',
          clientPhone: client.phone ?? null,
          notes: body.notes || null,
          status: 'confirmed' as const
        }))
      );

      const [created] = await tx
        .select({
          id: recurringSeries.id,
          clientId: recurringSeries.clientId,
          serviceId: recurringSeries.serviceId,
          staffId: recurringSeries.staffId,
          frequency: recurringSeries.frequency,
          timeSlot: recurringSeries.timeSlot,
          startDate: recurringSeries.startDate,
          occurrences: recurringSeries.occurrences,
          notes: recurringSeries.notes,
          isActive: recurringSeries.isActive,
          createdBy: recurringSeries.createdBy,
          createdAt: recurringSeries.createdAt,
          serviceName: services.name,
          serviceDuration: services.duration,
          servicePrice: services.price,
          barberName: users.displayName
        })
        .from(recurringSeries)
        .innerJoin(services, eq(recurringSeries.serviceId, services.id))
        .innerJoin(users, eq(recurringSeries.staffId, users.id))
        .where(eq(recurringSeries.id, seriesId))
        .limit(1);

      return {
        conflict: null,
        created,
        occurrences,
        availableCount,
        conflictCount
      };
    });

    if (txResult.conflict === 'none_available') {
      return json(
        {
          error: 'Geen van de gekozen momenten is beschikbaar',
          occurrences: txResult.occurrences,
          availableCount: txResult.availableCount,
          conflictCount: txResult.conflictCount
        },
        { status: 409 }
      );
    }

    if (txResult.conflict === 'has_conflicts') {
      return json(
        {
          error: 'Er zijn conflicten in de gekozen reeks',
          occurrences: txResult.occurrences,
          availableCount: txResult.availableCount,
          conflictCount: txResult.conflictCount
        },
        { status: 409 }
      );
    }

    const { serviceName, serviceDuration, servicePrice, barberName, ...seriesRecord } = txResult.created;
    const scheduledDates = txResult.occurrences.filter((o) => o.available).map((o) => o.date);

    // Send confirmation email to the client (when email is available) and notify the owner.
    try {
      const siteUrl = PUBLIC_SITE_URL || 'https://cyrusbarbershop.nl';
      const recurringMeta = {
        frequencyLabel: RECURRING_FREQUENCY_LABELS[body.frequency],
        dates: scheduledDates,
        skippedCount: txResult.conflictCount
      };
      const recipientEmail = client.email?.trim() || '';

      if (recipientEmail) {
        const mailResult = await sendBookingConfirmation({
          to: recipientEmail,
          clientName: client.name,
          serviceName,
          barberName,
          date: scheduledDates[0] ?? body.startDate,
          time: body.timeSlot,
          duration: serviceDuration,
          price: servicePrice,
          notes: body.notes || null,
          siteUrl,
          appointmentId: seriesRecord.id,
          recurring: recurringMeta
        });
        if (!mailResult.ok) {
          console.error('[RECURRING_BOOKING] Confirmation email not sent:', mailResult.reason);
        }
      }

      const notifyResult = await sendBookingNotification({
        clientName: client.name,
        clientEmail: recipientEmail || null,
        clientPhone: client.phone || null,
        serviceName,
        barberName,
        date: scheduledDates[0] ?? body.startDate,
        time: body.timeSlot,
        duration: serviceDuration,
        price: servicePrice,
        notes: body.notes || null,
        siteUrl,
        appointmentId: seriesRecord.id,
        source: 'admin',
        recurring: recurringMeta
      });
      if (!notifyResult.ok) {
        console.error('[RECURRING_BOOKING] Owner notification not sent:', notifyResult.reason);
      }
    } catch (mailError) {
      console.error('[RECURRING_BOOKING] Unexpected error while sending recurring emails:', mailError);
    }

    return json(
      {
        series: {
          ...seriesRecord,
          startDate: formatDateKey(seriesRecord.startDate),
          timeSlot: formatTimeKey(seriesRecord.timeSlot) ?? body.timeSlot,
          createdAt: seriesRecord.createdAt instanceof Date ? seriesRecord.createdAt.toISOString() : seriesRecord.createdAt
        },
        createdCount: txResult.availableCount,
        skippedCount: txResult.conflictCount,
        occurrences: txResult.occurrences
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof SchedulingError) {
      return json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('Fout bij verwerken terugkerende reeks:', error);
    return json({ error: 'Er is iets misgegaan bij het verwerken van de vaste reeks' }, { status: 500 });
  }
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) return json({ error: 'Niet ingelogd' }, { status: 401 });

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return json({ error: 'Ongeldige aanvraag' }, { status: 400 });
  }

  const seriesId = parsePositiveId((rawBody as Record<string, unknown>)?.id);
  if (!seriesId) return json({ error: 'Ongeldig reeks-ID' }, { status: 400 });

  const rows = await db
    .select()
    .from(recurringSeries)
    .where(eq(recurringSeries.id, seriesId))
    .limit(1);

  const series = rows[0];
  if (!series) return json({ error: 'Reeks niet gevonden' }, { status: 404 });

  const canModify =
    locals.user.role === 'owner' ||
    locals.user.role === 'manager' ||
    series.staffId === locals.user.id;
  if (!canModify) return json({ error: 'Geen toegang' }, { status: 403 });

  const today = formatDateKey(new Date());

  const cancelledCount = await db.transaction(async (tx) => {
    await tx
      .update(recurringSeries)
      .set({ isActive: false })
      .where(eq(recurringSeries.id, seriesId));

    const updated = await tx
      .update(appointments)
      .set({ status: 'cancelled' })
      .where(
        and(
          eq(appointments.recurringSeriesId, seriesId),
          eq(appointments.status, 'confirmed'),
          sql`${appointments.date} >= ${today}`
        )
      );

    return Number(updated[0]?.affectedRows ?? 0);
  });

  return json({ success: true, cancelledCount });
};
