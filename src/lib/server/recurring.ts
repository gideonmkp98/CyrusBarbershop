import {
  formatDateKey,
  SchedulingError,
  timeToMinutes,
  validateAppointmentConfiguration
} from '$lib/server/scheduling';
import { generateRecurringDates, type RecurringFrequency } from '$lib/utils/recurring';

export { generateRecurringDates, type RecurringFrequency };

export type RecurringOccurrenceCheck = {
  date: string;
  timeSlot: string;
  available: boolean;
  reason?: string;
  code?: string;
};

export async function evaluateRecurringOccurrences(
  database: any,
  params: {
    serviceId: number;
    staffId: number;
    startDate: string;
    timeSlot: string;
    frequency: RecurringFrequency;
    occurrences: number;
  },
  options: { now?: Date } = {}
): Promise<RecurringOccurrenceCheck[]> {
  let dates: string[];
  try {
    dates = generateRecurringDates(params.startDate, params.frequency, params.occurrences);
  } catch {
    throw new SchedulingError('Ongeldige startdatum', 400, 'INVALID_DATE');
  }

  const slotMinutes = timeToMinutes(params.timeSlot);
  const now = options.now ?? new Date();
  const todayKey = formatDateKey(now);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const results: RecurringOccurrenceCheck[] = [];

  for (const date of dates) {
    if (date < todayKey) {
      results.push({
        date,
        timeSlot: params.timeSlot,
        available: false,
        reason: 'Datum ligt in het verleden',
        code: 'PAST_DATE'
      });
      continue;
    }

    if (date === todayKey && slotMinutes <= currentMinutes) {
      results.push({
        date,
        timeSlot: params.timeSlot,
        available: false,
        reason: 'Tijdstip is al verstreken',
        code: 'PAST_TIME'
      });
      continue;
    }

    try {
      await validateAppointmentConfiguration(
        database,
        {
          serviceId: params.serviceId,
          staffId: params.staffId,
          date,
          timeSlot: params.timeSlot
        },
        { enforceBookingWindow: false }
      );
      results.push({ date, timeSlot: params.timeSlot, available: true });
    } catch (error) {
      if (error instanceof SchedulingError) {
        results.push({
          date,
          timeSlot: params.timeSlot,
          available: false,
          reason: error.message,
          code: error.code
        });
      } else {
        throw error;
      }
    }
  }

  return results;
}
