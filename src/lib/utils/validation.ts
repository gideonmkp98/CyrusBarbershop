import { z } from 'zod';

export const appointmentSchema = z.object({
  serviceId: z.number().int().positive(),
  staffId: z.number().int().positive().optional(),
  clientId: z.number().int().positive().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: z.string().regex(/^\d{2}:\d{2}$/),
  clientName: z.string().min(2).max(100),
  clientEmail: z.string().email().optional(),
  clientPhone: z.string().regex(/^[\d\s\-\+\(\)]{6,20}$/, 'Ongeldig telefoonnummer').optional(),
  notes: z.string().max(1000).optional(),
  addOnIds: z.array(z.number().int().positive()).optional().default([])
});

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  message: z.string().trim().min(3).max(2000),
  // Anti-spam: honeypot must be empty, render_time must be >= 1500ms (bots
  // fill the form instantly or skip the field). Both are validated server-side.
  hp: z.string().max(0).optional().default(''),
  renderTime: z.number().int().min(1500).optional()
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

export const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).regex(/[A-Z]/, 'Minimaal één hoofdletter').regex(/[a-z]/, 'Minimaal één kleine letter').regex(/[0-9]/, 'Minimaal één cijfer'),
  displayName: z.string().min(2).max(100)
});

const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ongeldige datum');
const timeKeySchema = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Ongeldig tijdstip');
const optionalTimeKeySchema = z.preprocess(
  (value) => (value === '' || value === undefined ? null : value),
  timeKeySchema.nullable()
).optional();

export const timeOffCreateSchema = z.object({
  staffId: z.number().int().positive().optional(),
  startDate: dateKeySchema,
  endDate: dateKeySchema,
  startTime: optionalTimeKeySchema,
  endTime: optionalTimeKeySchema,
  reason: z.string().trim().max(500).optional().default(''),
  direct: z.boolean().optional().default(false),
  confirmConflicts: z.boolean().optional().default(false)
}).superRefine((data, ctx) => {
  const hasStart = Boolean(data.startTime);
  const hasEnd = Boolean(data.endTime);
  if (hasStart !== hasEnd) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Vul zowel een begin- als eindtijd in',
      path: [hasStart ? 'endTime' : 'startTime']
    });
    return;
  }
  if (hasStart && hasEnd) {
    if (data.startDate !== data.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Vrije uren kunnen alleen voor één dag worden aangevraagd',
        path: ['endDate']
      });
      return;
    }
    if (data.startTime! >= data.endTime!) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'De eindtijd moet na de begintijd liggen',
        path: ['endTime']
      });
    }
  }
});

export const timeOffReviewSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(['approved', 'rejected']),
  reviewerNote: z.string().trim().max(500).optional().default(''),
  confirmConflicts: z.boolean().optional().default(false)
});

export const shopClosureCreateSchema = z.object({
  startDate: dateKeySchema,
  endDate: dateKeySchema,
  startTime: optionalTimeKeySchema,
  endTime: optionalTimeKeySchema,
  reason: z.string().trim().max(255).optional().default(''),
  showReason: z.boolean().optional().default(false),
  confirmConflicts: z.boolean().optional().default(false)
}).superRefine((data, ctx) => {
  const hasStart = Boolean(data.startTime);
  const hasEnd = Boolean(data.endTime);
  if (hasStart !== hasEnd) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Vul zowel een begin- als eindtijd in',
      path: [hasStart ? 'endTime' : 'startTime']
    });
    return;
  }
  if (hasStart && hasEnd) {
    if (data.startDate !== data.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Afwijkende openingstijden met uren kunnen alleen voor één dag worden ingesteld',
        path: ['endDate']
      });
      return;
    }
    if (data.startTime! >= data.endTime!) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'De eindtijd moet na de begintijd liggen',
        path: ['endTime']
      });
    }
  }
});

export const shopClosureUpdateSchema = z.object({
  id: z.number().int().positive(),
  showReason: z.boolean()
});

export const appointmentRescheduleSchema = z.object({
  id: z.number().int().positive(),
  serviceId: z.number().int().positive(),
  staffId: z.number().int().positive(),
  date: dateKeySchema,
  timeSlot: z.string().regex(/^\d{2}:\d{2}$/)
});

const emptyToNull = (value: unknown) => {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }
  return value;
};

export const clientCreateSchema = z.object({
  name: z.string().trim().min(2, 'Naam moet minimaal 2 tekens bevatten').max(100, 'Naam mag maximaal 100 tekens bevatten'),
  email: z.preprocess(
    emptyToNull,
    z.string().email('Ongeldig e-mailadres').max(255, 'E-mailadres mag maximaal 255 tekens bevatten').nullable()
  ).optional().default(null),
  phone: z.preprocess(
    emptyToNull,
    z.string().regex(/^[\d\s\-+()]{6,20}$/, 'Ongeldig telefoonnummer').nullable()
  ).optional().default(null),
  notes: z.preprocess(
    emptyToNull,
    z.string().max(2000, 'Notities mogen maximaal 2000 tekens bevatten').nullable()
  ).optional().default(null)
});

export const clientUpdateSchema = clientCreateSchema.extend({
  id: z.number().int().positive()
});

export const recurringCreateSchema = z.object({
  clientId: z.number().int().positive(),
  serviceId: z.number().int().positive(),
  staffId: z.number().int().positive(),
  frequency: z.enum(['weekly', 'biweekly', 'every_4_weeks', 'monthly']),
  startDate: dateKeySchema,
  timeSlot: timeKeySchema,
  occurrences: z.number().int().min(2, 'Minimaal 2 herhalingen').max(26, 'Maximaal 26 herhalingen'),
  notes: z.string().trim().max(1000).optional().default(''),
  dryRun: z.boolean().optional().default(false),
  skipConflicts: z.boolean().optional().default(true)
});
