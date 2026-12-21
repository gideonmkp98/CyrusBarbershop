import 'dotenv/config';
import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { and, eq, inArray, like } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import * as schema from './schema';
import {
  appointments,
  clients,
  services,
  shopClosures,
  staffSchedules,
  staffTimeOff,
  users
} from './schema';
import { resolveOrCreateClientForAppointment } from '../clients';

const DEMO_EMAIL_SUFFIX = '.demo@example.com';
const DEMO_TIME_OFF_REASONS = [
  'Tandarts (demo)',
  'Fysiotherapeut (demo)',
  'Vrije dag (demo)',
  'Huisarts (demo)',
  'Opleiding (demo)'
];
const DEMO_CLOSURE_REASONS = [
  'Teamuitje (demo)',
  'Onderhoud salon (demo)'
];

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function addDays(base: Date, days: number): Date {
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function startOfWeekMonday(date: Date): Date {
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(date, diff);
}

function toDbDate(date: Date): Date {
  return new Date(`${localDateKey(date)}T00:00:00`);
}

async function ensureBarberSchedule(
  db: any,
  staffId: number,
  weekdayOpen: string,
  weekdayClose: string,
  satOpen: string,
  satClose: string,
  workDays: number[] = [1, 2, 3, 4, 5, 6]
) {
  const existing = await db
    .select({ id: staffSchedules.id, dayOfWeek: staffSchedules.dayOfWeek })
    .from(staffSchedules)
    .where(eq(staffSchedules.staffId, staffId));

  const byDay = new Map<number, number>(existing.map((r: any) => [r.dayOfWeek, r.id]));

  for (let day = 1; day <= 6; day++) {
    const worksDay = workDays.includes(day);
    const openTime = worksDay ? (day === 6 ? satOpen : weekdayOpen) : null;
    const closeTime = worksDay ? (day === 6 ? satClose : weekdayClose) : null;
    const existingId = byDay.get(day);
    if (existingId) {
      await db
        .update(staffSchedules)
        .set({ openTime, closeTime, isActive: worksDay })
        .where(eq(staffSchedules.id, existingId));
    } else if (worksDay) {
      await db.insert(staffSchedules).values({
        staffId,
        dayOfWeek: day,
        openTime,
        closeTime,
        isActive: true
      });
    }
  }
}

async function seedDemo() {
  const DATABASE_URL = process.env.DATABASE_URL;
  if (!DATABASE_URL) {
    console.error('DATABASE_URL environment variable is not set');
    process.exit(1);
  }

  const connection = await mysql.createConnection(DATABASE_URL);
  const db = drizzle(connection, { schema, mode: 'default' });

  console.log('Seeding demo data...');

  // 1. Verify services exist
  const activeServices = await db
    .select({ id: services.id, name: services.name, slug: services.slug, category: services.category })
    .from(services)
    .where(eq(services.isActive, true));

  const treatmentServices = activeServices.filter((s) => s.category !== 'extra');
  if (treatmentServices.length === 0) {
    console.error('Geen diensten gevonden. Draai eerst: npm run db:seed');
    await connection.end();
    process.exit(1);
  }

  const serviceBySlug = new Map(treatmentServices.map((s) => [s.slug, s.id]));
  const pickService = (slug: string, fallbackIdx = 0) =>
    serviceBySlug.get(slug) ?? treatmentServices[fallbackIdx % treatmentServices.length].id;

  // 2. Ensure owner is active barber + has schedules
  const ownerRows = await db
    .select({ id: users.id, email: users.email, displayName: users.displayName })
    .from(users)
    .where(eq(users.role, 'owner'))
    .limit(1);

  if (!ownerRows[0]) {
    console.error('Geen owner-account gevonden. Draai eerst: npm run db:seed');
    await connection.end();
    process.exit(1);
  }

  const ownerId = ownerRows[0].id;
  await db.update(users).set({ isBarber: true, isActive: true }).where(eq(users.id, ownerId));
  await ensureBarberSchedule(db, ownerId, '09:00:00', '20:00:00', '10:00:00', '18:00:00');

  // 3. Upsert second demo barber (Daan Vermeer)
  const demoBarberEmail = 'daan@cyrusbarbershop.nl';
  const existingDaan = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, demoBarberEmail))
    .limit(1);

  let daanId: number;
  if (existingDaan[0]) {
    daanId = existingDaan[0].id;
    await db
      .update(users)
      .set({ displayName: 'Daan Vermeer', role: 'staff', isBarber: true, isActive: true, deletedAt: null })
      .where(eq(users.id, daanId));
  } else {
    const passwordHash = await bcrypt.hash('Demo1234!', 12);
    const inserted = await db.insert(users).values({
      email: demoBarberEmail,
      passwordHash,
      displayName: 'Daan Vermeer',
      role: 'staff',
      isBarber: true,
      isActive: true
    });
    daanId = inserted[0].insertId;
  }
  await ensureBarberSchedule(db, daanId, '09:30:00', '18:00:00', '10:00:00', '17:00:00');

  // 3b. Upsert third demo barber (Karim El Amrani - works Tue-Sat, off Monday)
  const karimEmail = 'karim@cyrusbarbershop.nl';
  const existingKarim = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, karimEmail))
    .limit(1);

  let karimId: number;
  if (existingKarim[0]) {
    karimId = existingKarim[0].id;
    await db
      .update(users)
      .set({ displayName: 'Karim El Amrani', role: 'staff', isBarber: true, isActive: true, deletedAt: null })
      .where(eq(users.id, karimId));
  } else {
    const passwordHash = await bcrypt.hash('Demo1234!', 12);
    const inserted = await db.insert(users).values({
      email: karimEmail,
      passwordHash,
      displayName: 'Karim El Amrani',
      role: 'staff',
      isBarber: true,
      isActive: true
    });
    karimId = inserted[0].insertId;
  }
  await ensureBarberSchedule(db, karimId, '10:00:00', '19:00:00', '10:00:00', '18:00:00', [2, 3, 4, 5, 6]);

  // 4. Clean previous demo records idempotently
  await db.delete(appointments).where(like(appointments.clientEmail, `%${DEMO_EMAIL_SUFFIX}`));
  await db.delete(clients).where(like(clients.email, `%${DEMO_EMAIL_SUFFIX}`));
  await db.delete(staffTimeOff).where(inArray(staffTimeOff.reason, DEMO_TIME_OFF_REASONS));
  await db.delete(shopClosures).where(inArray(shopClosures.reason, DEMO_CLOSURE_REASONS));

  // 5. Compute relative dates around today
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = localDateKey(today);
  const monday = startOfWeekMonday(today);

  // Days in current week (Mon=0 .. Sat=5)
  const mon = addDays(monday, 0);
  const tue = addDays(monday, 1);
  const wed = addDays(monday, 2);
  const thu = addDays(monday, 3);
  const fri = addDays(monday, 4);
  const sat = addDays(monday, 5);

  // Next week & 2 weeks out
  const nextMon = addDays(monday, 7);
  const nextTue = addDays(monday, 8);
  const nextWed = addDays(monday, 9);
  const nextThu = addDays(monday, 10);
  const nextFri = addDays(monday, 11);
  const week2Mon = addDays(monday, 14);

  // Last week & last month
  const prevMon = addDays(monday, -7);
  const prevWed = addDays(monday, -5);
  const prevFri = addDays(monday, -3);
  const prevSat = addDays(monday, -2);
  const lastMonth1 = addDays(monday, -21);
  const lastMonth2 = addDays(monday, -23);
  const lastMonth3 = addDays(monday, -28);

  const statusForDay = (d: Date): 'completed' | 'confirmed' =>
    localDateKey(d) < todayKey ? 'completed' : 'confirmed';

  type SeedAppointment = {
    serviceId: number;
    staffId: number;
    date: Date;
    timeSlot: string;
    clientName: string;
    clientEmail: string;
    clientPhone: string;
    notes: string;
    status: 'confirmed' | 'completed' | 'cancelled' | 'no_show';
  };

  const demoAppointments: SeedAppointment[] = [
    // ── Deze week: bewust gaten (vrije ruimte) vóór, tussen en na afspraken ──
    {
      serviceId: pickService('haarknippen'),
      staffId: ownerId,
      date: mon,
      timeSlot: '09:30',
      clientName: 'Bram de Vries',
      clientEmail: `bram.devries${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 11223344',
      notes: 'Graag zijkanten wat korter [DEMO]',
      status: statusForDay(mon)
    },
    {
      serviceId: pickService('fade', 1),
      staffId: ownerId,
      date: mon,
      timeSlot: '11:30',
      clientName: 'Sem van Dijk',
      clientEmail: `sem.vandijk${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 22334455',
      notes: 'Mid fade [DEMO]',
      status: statusForDay(mon)
    },
    {
      serviceId: pickService('baardtrim-vorm', 3),
      staffId: daanId,
      date: mon,
      timeSlot: '10:30',
      clientName: 'Lucas Bakker',
      clientEmail: `lucas.bakker${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 33445566',
      notes: '[DEMO]',
      status: statusForDay(mon)
    },
    {
      serviceId: pickService('de-klassieke', 2),
      staffId: ownerId,
      date: tue,
      timeSlot: '10:00',
      clientName: 'Noah Visser',
      clientEmail: `noah.visser${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 44556677',
      notes: '[DEMO]',
      status: statusForDay(tue)
    },
    {
      serviceId: pickService('haarknippen'),
      staffId: ownerId,
      date: tue,
      timeSlot: '12:00',
      clientName: 'Milan Smit',
      clientEmail: `milan.smit${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 55667788',
      notes: 'Geannuleerd door klant [DEMO]',
      status: 'cancelled'
    },
    {
      serviceId: pickService('the-works', 6),
      staffId: ownerId,
      date: tue,
      timeSlot: '14:00',
      clientName: 'Jesse Mulder',
      clientEmail: `jesse.mulder${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 66778899',
      notes: '[DEMO]',
      status: statusForDay(tue)
    },
    {
      serviceId: pickService('fade', 1),
      staffId: daanId,
      date: tue,
      timeSlot: '13:00',
      clientName: 'Thijs Bos',
      clientEmail: `thijs.bos${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 77889900',
      notes: '[DEMO]',
      status: statusForDay(tue)
    },
    {
      serviceId: pickService('haarknippen'),
      staffId: ownerId,
      date: wed,
      timeSlot: '09:30',
      clientName: 'Daan Meijer',
      clientEmail: `daan.meijer${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 88990011',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('warme-scheerbeurt', 4),
      staffId: ownerId,
      date: wed,
      timeSlot: '11:30',
      clientName: 'Finn Hendriks',
      clientEmail: `finn.hendriks${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 99001122',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('fade', 1),
      staffId: ownerId,
      date: wed,
      timeSlot: '14:15',
      clientName: 'Levi Dekker',
      clientEmail: `levi.dekker${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 12121212',
      notes: 'Afgezegd wegens ziekte [DEMO]',
      status: 'cancelled'
    },
    {
      serviceId: pickService('baard-design', 5),
      staffId: daanId,
      date: wed,
      timeSlot: '15:30',
      clientName: 'Max van Leeuwen',
      clientEmail: `max.vanleeuwen${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 23232323',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    // Donderdag: Owner heeft vrije uren 13:00-15:00, afspraken ervoor en erna
    {
      serviceId: pickService('haarknippen'),
      staffId: ownerId,
      date: thu,
      timeSlot: '10:00',
      clientName: 'Timo Kok',
      clientEmail: `timo.kok${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 34343434',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('fade', 1),
      staffId: ownerId,
      date: thu,
      timeSlot: '16:00',
      clientName: 'Gijs Janssen',
      clientEmail: `gijs.janssen${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 45454545',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('de-klassieke', 2),
      staffId: daanId,
      date: thu,
      timeSlot: '11:00',
      clientName: 'Ruben Peters',
      clientEmail: `ruben.peters${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 56565656',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('haarknippen'),
      staffId: ownerId,
      date: fri,
      timeSlot: '10:30',
      clientName: 'Niek van den Berg',
      clientEmail: `niek.vandenberg${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 67676767',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('baardtrim-vorm', 3),
      staffId: ownerId,
      date: fri,
      timeSlot: '13:30',
      clientName: 'Koen Vos',
      clientEmail: `koen.vos${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 78787878',
      notes: 'Kon niet komen [DEMO]',
      status: 'cancelled'
    },
    {
      serviceId: pickService('the-works', 6),
      staffId: ownerId,
      date: sat,
      timeSlot: '11:00',
      clientName: 'Stijn Kuiper',
      clientEmail: `stijn.kuiper${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 89898989',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('fade', 1),
      staffId: daanId,
      date: sat,
      timeSlot: '13:30',
      clientName: 'Jeroen Brouwer',
      clientEmail: `jeroen.brouwer${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 90909090',
      notes: '[DEMO]',
      status: 'confirmed'
    },

    // ── Volgende week ──
    {
      serviceId: pickService('haarknippen'),
      staffId: ownerId,
      date: nextMon,
      timeSlot: '10:00',
      clientName: 'Bas Timmermans',
      clientEmail: `bas.timmermans${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 14141414',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('fade', 1),
      staffId: ownerId,
      date: nextTue,
      timeSlot: '12:30',
      clientName: 'Olivier Scholten',
      clientEmail: `olivier.scholten${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 15151515',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('haarknippen'),
      staffId: daanId,
      date: nextThu,
      timeSlot: '11:00',
      clientName: 'Sander Groen',
      clientEmail: `sander.groen${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 16161616',
      notes: 'Geannuleerd [DEMO]',
      status: 'cancelled'
    },
    {
      serviceId: pickService('de-klassieke', 2),
      staffId: ownerId,
      date: nextFri,
      timeSlot: '10:00',
      clientName: 'Martijn de Groot',
      clientEmail: `martijn.degroot${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 17171717',
      notes: '[DEMO]',
      status: 'confirmed'
    },

    // ── Vorige week (historie) ──
    {
      serviceId: pickService('haarknippen'),
      staffId: ownerId,
      date: prevMon,
      timeSlot: '10:00',
      clientName: 'Rick Verhoeven',
      clientEmail: `rick.verhoeven${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 21212121',
      notes: '[DEMO]',
      status: 'completed'
    },
    {
      serviceId: pickService('fade', 1),
      staffId: ownerId,
      date: prevWed,
      timeSlot: '11:30',
      clientName: 'Joost van der Linden',
      clientEmail: `joost.vanderlinden${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 24242424',
      notes: '[DEMO]',
      status: 'completed'
    },
    {
      serviceId: pickService('baardtrim-vorm', 3),
      staffId: daanId,
      date: prevWed,
      timeSlot: '14:00',
      clientName: 'Tom Prins',
      clientEmail: `tom.prins${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 25252525',
      notes: 'Niet verschenen zonder bericht [DEMO]',
      status: 'no_show'
    },
    {
      serviceId: pickService('warme-scheerbeurt', 4),
      staffId: ownerId,
      date: prevFri,
      timeSlot: '15:00',
      clientName: 'Pieter Vermeulen',
      clientEmail: `pieter.vermeulen${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 26262626',
      notes: 'Afgebeld [DEMO]',
      status: 'cancelled'
    },
    {
      serviceId: pickService('the-works', 6),
      staffId: ownerId,
      date: prevSat,
      timeSlot: '10:30',
      clientName: 'Wouter Maas',
      clientEmail: `wouter.maas${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 27272727',
      notes: '[DEMO]',
      status: 'completed'
    },

    // ── Afgelopen maand (historie) ──
    {
      serviceId: pickService('de-klassieke', 2),
      staffId: ownerId,
      date: lastMonth1,
      timeSlot: '11:00',
      clientName: 'Hendrik Willems',
      clientEmail: `hendrik.willems${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 31313131',
      notes: '[DEMO]',
      status: 'completed'
    },
    {
      serviceId: pickService('fade', 1),
      staffId: daanId,
      date: lastMonth2,
      timeSlot: '14:30',
      clientName: 'Arjan Kramer',
      clientEmail: `arjan.kramer${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 32323232',
      notes: 'Op tijd geannuleerd [DEMO]',
      status: 'cancelled'
    },
    {
      serviceId: pickService('haarknippen'),
      staffId: ownerId,
      date: lastMonth3,
      timeSlot: '09:30',
      clientName: 'Niels Scholten',
      clientEmail: `niels.scholten${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 33333333',
      notes: '[DEMO]',
      status: 'completed'
    },

    // ── Karim El Amrani (di-za, maandag vrij) ──
    {
      serviceId: pickService('fade', 1),
      staffId: karimId,
      date: tue,
      timeSlot: '10:00',
      clientName: 'Youssef Benali',
      clientEmail: `youssef.benali${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 41414141',
      notes: 'Skin fade [DEMO]',
      status: statusForDay(tue)
    },
    {
      serviceId: pickService('baard-design', 5),
      staffId: karimId,
      date: tue,
      timeSlot: '14:00',
      clientName: 'Samir El Idrissi',
      clientEmail: `samir.elidrissi${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 42424242',
      notes: '[DEMO]',
      status: statusForDay(tue)
    },
    {
      serviceId: pickService('haarknippen'),
      staffId: karimId,
      date: wed,
      timeSlot: '11:30',
      clientName: 'Bram de Vries',
      clientEmail: `bram.devries${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 11223344',
      notes: 'Vaste klant bij Karim [DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('de-klassieke', 2),
      staffId: karimId,
      date: thu,
      timeSlot: '13:00',
      clientName: 'Bilal Haddad',
      clientEmail: `bilal.haddad${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 43434343',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('fade', 1),
      staffId: karimId,
      date: fri,
      timeSlot: '14:00',
      clientName: 'Kevin Brouwer',
      clientEmail: `kevin.brouwer${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 44444444',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('the-works', 6),
      staffId: karimId,
      date: sat,
      timeSlot: '11:00',
      clientName: 'Rico van der Meer',
      clientEmail: `rico.vandermeer${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 45454545',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('haarknippen'),
      staffId: karimId,
      date: nextTue,
      timeSlot: '12:30',
      clientName: 'Youssef Benali',
      clientEmail: `youssef.benali${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 41414141',
      notes: 'Terugkerende klant [DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('warme-scheerbeurt', 4),
      staffId: karimId,
      date: nextWed,
      timeSlot: '15:00',
      clientName: 'Tariq Amrani',
      clientEmail: `tariq.amrani${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 46464646',
      notes: '[DEMO]',
      status: 'confirmed'
    },
    {
      serviceId: pickService('fade', 1),
      staffId: karimId,
      date: prevWed,
      timeSlot: '11:30',
      clientName: 'Samir El Idrissi',
      clientEmail: `samir.elidrissi${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 42424242',
      notes: '[DEMO]',
      status: 'completed'
    },
    {
      serviceId: pickService('baardtrim-vorm', 3),
      staffId: karimId,
      date: prevSat,
      timeSlot: '15:30',
      clientName: 'Bilal Haddad',
      clientEmail: `bilal.haddad${DEMO_EMAIL_SUFFIX}`,
      clientPhone: '06 43434343',
      notes: '[DEMO]',
      status: 'completed'
    }
  ];

  for (const appt of demoAppointments) {
    const resolved = await resolveOrCreateClientForAppointment(db, {
      clientName: appt.clientName,
      clientEmail: appt.clientEmail,
      clientPhone: appt.clientPhone
    });
    await db.insert(appointments).values({
      ...appt,
      clientId: resolved.clientId,
      date: toDbDate(appt.date)
    });
  }

  // 6. Seed staff_time_off (vrije uren + vrije dag)
  await db.insert(staffTimeOff).values([
    {
      staffId: ownerId,
      startDate: toDbDate(thu),
      endDate: toDbDate(thu),
      startTime: '13:00:00',
      endTime: '15:00:00',
      reason: 'Tandarts (demo)',
      status: 'approved',
      entryType: 'direct',
      requestedBy: ownerId,
      reviewedBy: ownerId,
      reviewedAt: new Date()
    },
    {
      staffId: daanId,
      startDate: toDbDate(nextTue),
      endDate: toDbDate(nextTue),
      startTime: '09:30:00',
      endTime: '11:30:00',
      reason: 'Fysiotherapeut (demo)',
      status: 'pending',
      entryType: 'request',
      requestedBy: daanId
    },
    {
      staffId: daanId,
      startDate: toDbDate(nextWed),
      endDate: toDbDate(nextWed),
      startTime: null,
      endTime: null,
      reason: 'Vrije dag (demo)',
      status: 'approved',
      entryType: 'direct',
      requestedBy: ownerId,
      reviewedBy: ownerId,
      reviewedAt: new Date()
    },
    {
      staffId: karimId,
      startDate: toDbDate(fri),
      endDate: toDbDate(fri),
      startTime: '11:00:00',
      endTime: '13:00:00',
      reason: 'Huisarts (demo)',
      status: 'approved',
      entryType: 'direct',
      requestedBy: ownerId,
      reviewedBy: ownerId,
      reviewedAt: new Date()
    },
    {
      staffId: karimId,
      startDate: toDbDate(nextThu),
      endDate: toDbDate(nextThu),
      startTime: null,
      endTime: null,
      reason: 'Opleiding (demo)',
      status: 'pending',
      entryType: 'request',
      requestedBy: karimId
    }
  ]);

  // 7. Seed shop_closures (gedeeltelijke sluiting + volledige dag gesloten)
  await db.insert(shopClosures).values([
    {
      startDate: toDbDate(nextFri),
      endDate: toDbDate(nextFri),
      startTime: '15:00:00',
      endTime: '20:00:00',
      reason: 'Teamuitje (demo)',
      showReason: false,
      createdBy: ownerId
    },
    {
      startDate: toDbDate(week2Mon),
      endDate: toDbDate(week2Mon),
      startTime: null,
      endTime: null,
      reason: 'Onderhoud salon (demo)',
      showReason: true,
      createdBy: ownerId
    }
  ]);

  const counts = demoAppointments.reduce<Record<string, number>>((acc, a) => {
    acc[a.status] = (acc[a.status] ?? 0) + 1;
    return acc;
  }, {});

  await connection.end();

  console.log('\n✓ Demo seed voltooid!');
  console.log(`  Afspraken: ${demoAppointments.length} totaal`, counts);
  console.log('  Afwezigheid: 5 (2 goedgekeurde vrije uren, 1 goedgekeurde vrije dag, 2 openstaande aanvragen)');
  console.log('  Winkelsluitingen: 2 (1 gedeeltelijke sluiting, 1 volledige dag)');
  console.log(`  Extra demo-barbers: ${demoBarberEmail} & ${karimEmail} (wachtwoord: Demo1234!)`);
}

seedDemo().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
