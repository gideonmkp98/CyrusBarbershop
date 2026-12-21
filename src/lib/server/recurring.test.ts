import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findNextOpenDate,
  formatBarberWorkingDays,
  formatSeriesScheduleLabel,
  generateRecurringDates,
  generateTimeOptions
} from '../utils/recurring';

test('weekly frequency generates 7-day intervals', () => {
  assert.deepEqual(
    generateRecurringDates('2026-12-03', 'weekly', 4),
    ['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24']
  );
});

test('biweekly frequency generates 14-day intervals', () => {
  assert.deepEqual(
    generateRecurringDates('2026-12-03', 'biweekly', 3),
    ['2026-12-03', '2026-12-17', '2026-12-31']
  );
});

test('every_4_weeks frequency generates 28-day intervals keeping the weekday', () => {
  assert.deepEqual(
    generateRecurringDates('2026-12-03', 'every_4_weeks', 3),
    ['2026-12-03', '2026-12-31', '2027-01-28']
  );
});

test('monthly frequency clamps end-of-month dates to last day of shorter months', () => {
  assert.deepEqual(
    generateRecurringDates('2026-01-31', 'monthly', 4),
    ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']
  );
});

test('monthly frequency handles leap-year February properly', () => {
  assert.deepEqual(
    generateRecurringDates('2028-01-31', 'monthly', 3),
    ['2028-01-31', '2028-02-29', '2028-03-31']
  );
});

test('formatSeriesScheduleLabel distinguishes monthly day-of-month from weekday-based frequencies', () => {
  assert.equal(
    formatSeriesScheduleLabel('monthly', '2026-12-04', '10:00:00'),
    'Elke 4e van de maand om 10:00'
  );
  assert.equal(
    formatSeriesScheduleLabel('weekly', '2026-12-04', '14:30'),
    'Vrijdag om 14:30'
  );
  assert.equal(
    formatSeriesScheduleLabel('biweekly', '2026-12-07', '09:30'),
    'Maandag om 09:30'
  );
  assert.equal(
    formatSeriesScheduleLabel('every_4_weeks', '2026-12-05', '11:15'),
    'Zaterdag om 11:15'
  );
});

test('generateTimeOptions generates 15-minute increments up to close - step', () => {
  assert.deepEqual(
    generateTimeOptions(9 * 60, 10 * 60 + 30, 15),
    ['09:00', '09:15', '09:30', '09:45', '10:00', '10:15']
  );
  assert.deepEqual(generateTimeOptions(10 * 60, 10 * 60, 15), []);
});

test('findNextOpenDate keeps open days and skips closed/off days', () => {
  // 2026-12-04 is Friday (5)
  assert.equal(findNextOpenDate('2026-12-04', [1, 2, 3, 4, 5, 6]), '2026-12-04');
  // 2026-12-06 is Sunday (7), closed -> skips to Monday 2026-12-07
  assert.equal(findNextOpenDate('2026-12-06', [1, 2, 3, 4, 5, 6]), '2026-12-07');
  // 2026-12-07 is Monday (1), barber works Tue-Sat -> skips to Tuesday 2026-12-08
  assert.equal(findNextOpenDate('2026-12-07', [2, 3, 4, 5, 6]), '2026-12-08');
  // Empty open days falls back to startDateKey
  assert.equal(findNextOpenDate('2026-12-06', []), '2026-12-06');
});

test('formatBarberWorkingDays groups consecutive days with identical hours', () => {
  const formatted = formatBarberWorkingDays([
    { dayOfWeek: 1, openTime: '09:30:00', closeTime: '18:00:00' },
    { dayOfWeek: 2, openTime: '09:30', closeTime: '18:00' },
    { dayOfWeek: 3, openTime: '09:30', closeTime: '18:00' },
    { dayOfWeek: 4, openTime: '09:30', closeTime: '18:00' },
    { dayOfWeek: 5, openTime: '09:30', closeTime: '18:00' },
    { dayOfWeek: 6, openTime: '10:00', closeTime: '17:00' }
  ]);
  assert.equal(formatted, 'ma–vr 09:30–18:00 · za 10:00–17:00');
  assert.equal(formatBarberWorkingDays([]), '');
});
