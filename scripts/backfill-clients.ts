import 'dotenv/config';
import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { asc, eq, isNull } from 'drizzle-orm';
import * as schema from '../src/lib/server/db/schema';
import { appointments, clients } from '../src/lib/server/db/schema';
import { resolveOrCreateClientForAppointment } from '../src/lib/server/clients';

async function backfillClients() {
  const DATABASE_URL = process.env.DATABASE_URL;
  if (!DATABASE_URL) {
    console.error('DATABASE_URL environment variable is not set');
    process.exit(1);
  }

  const connection = await mysql.createConnection(DATABASE_URL);
  const db = drizzle(connection, { schema, mode: 'default' });

  try {
    const existingClients = await db.select({ id: clients.id }).from(clients);
    const knownClientIds = new Set<number>(existingClients.map((c) => c.id));

    const unlinked = await db
      .select({
        id: appointments.id,
        clientName: appointments.clientName,
        clientEmail: appointments.clientEmail,
        clientPhone: appointments.clientPhone
      })
      .from(appointments)
      .where(isNull(appointments.clientId))
      .orderBy(asc(appointments.createdAt), asc(appointments.id));

    let linked = 0;
    let created = 0;
    let skippedWalkIns = 0;

    for (const appt of unlinked) {
      await db.transaction(async (tx) => {
        const resolved = await resolveOrCreateClientForAppointment(tx, {
          clientName: appt.clientName,
          clientEmail: appt.clientEmail,
          clientPhone: appt.clientPhone
        });

        if (resolved.clientId === null) {
          skippedWalkIns++;
          return;
        }

        await tx
          .update(appointments)
          .set({ clientId: resolved.clientId })
          .where(eq(appointments.id, appt.id));

        if (knownClientIds.has(resolved.clientId)) {
          linked++;
        } else {
          knownClientIds.add(resolved.clientId);
          created++;
        }
      });
    }

    console.log(
      `Backfill voltooid: ${unlinked.length} verwerkt (${created} nieuwe klanten, ${linked} gekoppeld aan bestaande klanten, ${skippedWalkIns} walk-ins zonder contactgegevens overgeslagen).`
    );
  } finally {
    await connection.end();
  }
}

backfillClients().catch((error) => {
  console.error('Backfill failed:', error);
  process.exit(1);
});
