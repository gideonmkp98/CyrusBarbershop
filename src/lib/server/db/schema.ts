import { mysqlTable, int, varchar, text, date, time, boolean, timestamp, decimal, mysqlEnum, index } from 'drizzle-orm/mysql-core';

export const services = mysqlTable('services', {
  id: int('id').primaryKey().autoincrement(),
  name: varchar('name', { length: 100 }).notNull(),
  slug: varchar('slug', { length: 120 }).notNull().unique(),
  description: text('description'),
  price: decimal('price', { precision: 10, scale: 2 }).notNull(),
  duration: int('duration').notNull().default(45),
  category: varchar('category', { length: 50 }).notNull().default('hair'),
  isSignature: boolean('is_signature').notNull().default(false),
  displayOrder: int('display_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow()
});

export const clients = mysqlTable('clients', {
  id: int('id').primaryKey().autoincrement(),
  name: varchar('name', { length: 100 }).notNull(),
  email: varchar('email', { length: 255 }).unique(),
  phone: varchar('phone', { length: 30 }),
  normalizedPhone: varchar('normalized_phone', { length: 20 }).unique(),
  notes: text('notes'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow()
}, (table) => [
  index('clients_name_idx').on(table.name)
]);

export const appointments = mysqlTable('appointments', {
  id: int('id').primaryKey().autoincrement(),
  serviceId: int('service_id').notNull(),
  staffId: int('staff_id').references(() => users.id),
  clientId: int('client_id').references(() => clients.id, { onDelete: 'set null' }),
  recurringSeriesId: int('recurring_series_id').references((): any => recurringSeries.id, { onDelete: 'set null' }),
  date: date('date').notNull(),
  timeSlot: varchar('time_slot', { length: 8 }).notNull(),
  clientName: varchar('client_name', { length: 100 }).notNull(),
  clientEmail: varchar('client_email', { length: 255 }).notNull(),
  clientPhone: varchar('client_phone', { length: 30 }),
  notes: text('notes'),
  status: mysqlEnum('status', ['confirmed', 'completed', 'cancelled', 'no_show']).notNull().default('confirmed'),
  createdAt: timestamp('created_at').notNull().defaultNow()
}, (table) => [
  index('appointments_client_id_idx').on(table.clientId)
]);

export const openingHours = mysqlTable('opening_hours', {
  id: int('id').primaryKey().autoincrement(),
  dayOfWeek: int('day_of_week').notNull(),
  openTime: time('open_time').notNull(),
  closeTime: time('close_time').notNull(),
  isActive: boolean('is_active').notNull().default(true)
});

export const blockedTimes = mysqlTable('blocked_times', {
  id: int('id').primaryKey().autoincrement(),
  date: date('date').notNull(),
  timeSlot: varchar('time_slot', { length: 8 }).notNull(),
  reason: varchar('reason', { length: 255 }),
  createdAt: timestamp('created_at').notNull().defaultNow()
});

export const users = mysqlTable('users', {
  id: int('id').primaryKey().autoincrement(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  displayName: varchar('display_name', { length: 100 }).notNull(),
  imageUrl: varchar('image_url', { length: 500 }),
  role: mysqlEnum('role', ['owner', 'manager', 'staff']).notNull().default('staff'),
  isBarber: boolean('is_barber').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').notNull().defaultNow()
});

export const sessions = mysqlTable('sessions', {
  id: int('id').primaryKey().autoincrement(),
  userId: int('user_id').notNull(),
  token: varchar('token', { length: 64 }).notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow()
});

export const staffSchedules = mysqlTable('staff_schedules', {
  id: int('id').primaryKey().autoincrement(),
  staffId: int('staff_id').notNull().references(() => users.id),
  dayOfWeek: int('day_of_week').notNull(),  // 1-7 (Monday-Sunday, 7 = Sunday)
  openTime: time('open_time'),              // NULL = not working this day
  closeTime: time('close_time'),
  isActive: boolean('is_active').notNull().default(true)
});

// A single model covers employee requests and approved/direct absences.
// Null start/end times represent a full-day or multi-day absence; this leaves
// room for partial-day support without changing the model later.
export const staffTimeOff = mysqlTable('staff_time_off', {
  id: int('id').primaryKey().autoincrement(),
  staffId: int('staff_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(),
  startTime: time('start_time'),
  endTime: time('end_time'),
  reason: varchar('reason', { length: 500 }),
  status: mysqlEnum('status', ['pending', 'approved', 'rejected']).notNull().default('pending'),
  entryType: mysqlEnum('entry_type', ['request', 'direct']).notNull().default('request'),
  requestedBy: int('requested_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedBy: int('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at'),
  reviewerNote: varchar('reviewer_note', { length: 500 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow()
});

export const appointmentAddOns = mysqlTable('appointment_add_ons', {
  id: int('id').primaryKey().autoincrement(),
  appointmentId: int('appointment_id').notNull().references(() => appointments.id, { onDelete: 'cascade' }),
  serviceId: int('service_id').notNull().references(() => services.id),
  price: decimal('price', { precision: 10, scale: 2 }).notNull(),
  duration: int('duration').notNull()
});

export const shopClosures = mysqlTable('shop_closures', {
  id: int('id').primaryKey().autoincrement(),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(),
  startTime: time('start_time'),
  endTime: time('end_time'),
  reason: varchar('reason', { length: 255 }),
  showReason: boolean('show_reason').notNull().default(false),
  createdBy: int('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').notNull().defaultNow()
});

export const recurringSeries = mysqlTable('recurring_series', {
  id: int('id').primaryKey().autoincrement(),
  clientId: int('client_id').notNull().references(() => clients.id, { onDelete: 'cascade' }),
  serviceId: int('service_id').notNull().references(() => services.id),
  staffId: int('staff_id').notNull().references(() => users.id),
  frequency: mysqlEnum('frequency', ['weekly', 'biweekly', 'every_4_weeks', 'monthly']).notNull(),
  timeSlot: varchar('time_slot', { length: 8 }).notNull(),
  startDate: date('start_date').notNull(),
  occurrences: int('occurrences').notNull(),
  notes: text('notes'),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: int('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').notNull().defaultNow()
});
