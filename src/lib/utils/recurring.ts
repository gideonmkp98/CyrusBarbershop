export type RecurringFrequency = 'weekly' | 'biweekly' | 'every_4_weeks' | 'monthly';

export const RECURRING_FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  weekly: 'Wekelijks',
  biweekly: 'Om de week',
  every_4_weeks: 'Elke 4 weken',
  monthly: 'Maandelijks'
};

export const RECURRING_FREQUENCY_DESCRIPTIONS: Record<RecurringFrequency, string> = {
  weekly: 'Elke 7 dagen',
  biweekly: 'Om de 2 weken',
  every_4_weeks: 'Vaste weekdag',
  monthly: 'Zelfde dag v/d maand'
};

const DUTCH_SHORT_DAYS: Record<number, string> = {
  1: 'ma',
  2: 'di',
  3: 'wo',
  4: 'do',
  5: 'vr',
  6: 'za',
  7: 'zo'
};

function formatDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function parseDateKeyLocal(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('Ongeldige datum');
  }
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  if (formatDateKey(parsed) !== value) {
    throw new Error('Ongeldige datum');
  }
  return parsed;
}

export function generateRecurringDates(
  startDate: string,
  frequency: RecurringFrequency,
  occurrences: number
): string[] {
  const base = parseDateKeyLocal(startDate);
  const count = Math.max(1, Math.min(26, Math.floor(occurrences)));
  const dates: string[] = [];

  for (let i = 0; i < count; i++) {
    if (frequency === 'monthly') {
      const targetYear = base.getFullYear();
      const targetMonth = base.getMonth() + i;
      const lastDayOfTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
      const clampedDay = Math.min(base.getDate(), lastDayOfTargetMonth);
      dates.push(formatDateKey(new Date(targetYear, targetMonth, clampedDay)));
    } else {
      const stepDays = frequency === 'weekly' ? 7 : frequency === 'biweekly' ? 14 : 28;
      const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i * stepDays);
      dates.push(formatDateKey(next));
    }
  }

  return dates;
}

/**
 * Formats a human-readable Dutch schedule label for an active recurring series.
 */
export function formatSeriesScheduleLabel(
  frequency: RecurringFrequency,
  startDate: string,
  timeSlot: string
): string {
  const time = timeSlot.slice(0, 5);
  if (frequency === 'monthly') {
    const parsed = parseDateKeyLocal(startDate);
    return `Elke ${parsed.getDate()}e van de maand om ${time}`;
  }
  const parsed = parseDateKeyLocal(startDate);
  const weekday = parsed.toLocaleDateString('nl-NL', { weekday: 'long' });
  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capitalized} om ${time}`;
}

/**
 * Generates sorted HH:MM options from openMinutes up to closeMinutes - stepMinutes.
 */
export function generateTimeOptions(
  openMinutes: number,
  closeMinutes: number,
  stepMinutes = 15
): string[] {
  if (!Number.isFinite(openMinutes) || !Number.isFinite(closeMinutes) || stepMinutes <= 0) {
    return [];
  }
  const options: string[] = [];
  for (let m = openMinutes; m <= closeMinutes - stepMinutes; m += stepMinutes) {
    const hours = Math.floor(m / 60);
    const mins = m % 60;
    options.push(`${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`);
  }
  return options;
}

/**
 * Returns the first date (>= startDateKey) whose ISO weekday (1=Mon..7=Sun) is in openDaysOfWeek.
 */
export function findNextOpenDate(startDateKey: string, openDaysOfWeek: number[]): string {
  if (openDaysOfWeek.length === 0) return startDateKey;
  const openSet = new Set(openDaysOfWeek);
  const base = parseDateKeyLocal(startDateKey);
  for (let offset = 0; offset < 7; offset++) {
    const candidate = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
    const isoDay = candidate.getDay() === 0 ? 7 : candidate.getDay();
    if (openSet.has(isoDay)) {
      return formatDateKey(candidate);
    }
  }
  return startDateKey;
}

/**
 * Summarizes a barber's weekly working days & hours into a compact Dutch string.
 */
export function formatBarberWorkingDays(
  schedules: Array<{ dayOfWeek: number; openTime: string; closeTime: string }>
): string {
  if (schedules.length === 0) return '';
  const sorted = [...schedules]
    .filter((s) => s.dayOfWeek >= 1 && s.dayOfWeek <= 7 && s.openTime && s.closeTime)
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek);
  if (sorted.length === 0) return '';

  const groups: Array<{ startDay: number; endDay: number; openTime: string; closeTime: string }> = [];
  for (const item of sorted) {
    const open = item.openTime.slice(0, 5);
    const close = item.closeTime.slice(0, 5);
    const prev = groups[groups.length - 1];
    if (prev && prev.endDay === item.dayOfWeek - 1 && prev.openTime === open && prev.closeTime === close) {
      prev.endDay = item.dayOfWeek;
    } else {
      groups.push({ startDay: item.dayOfWeek, endDay: item.dayOfWeek, openTime: open, closeTime: close });
    }
  }

  return groups
    .map((g) => {
      const dayLabel =
        g.startDay === g.endDay
          ? DUTCH_SHORT_DAYS[g.startDay]
          : `${DUTCH_SHORT_DAYS[g.startDay]}–${DUTCH_SHORT_DAYS[g.endDay]}`;
      return `${dayLabel} ${g.openTime}–${g.closeTime}`;
    })
    .join(' · ');
}
