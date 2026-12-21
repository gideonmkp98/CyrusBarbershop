import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildBarberShortNames,
  buildDayTimeline,
  buildMultiBarberDayTimeline,
  formatDurationDutch,
  getEffectiveWorkWindow,
  groupConsecutiveFreeSlots
} from './calendar-gaps';

test('formatDurationDutch formats minutes, whole hours, and mixed hours + minutes', () => {
  assert.equal(formatDurationDutch(45), '45 min');
  assert.equal(formatDurationDutch(120), '2 uur');
  assert.equal(formatDurationDutch(75), '1u 15m');
});

test('emits free blocks before, between, and after appointments within working hours', () => {
  const result = buildDayTimeline({
    workWindow: { start: 540, end: 1020 }, // 09:00 - 17:00
    appointments: [
      { timeSlot: '10:00', duration: 45, status: 'confirmed' },
      { timeSlot: '12:00', duration: 60, status: 'confirmed' }
    ],
    timeOff: []
  });

  const freeBlocks = result.items.filter((item) => item.type === 'free');
  assert.deepEqual(
    freeBlocks.map((b) => ({ start: b.startTime, end: b.endTime, dur: b.durationMinutes })),
    [
      { start: '09:00', end: '10:00', dur: 60 },
      { start: '10:45', end: '12:00', dur: 75 },
      { start: '13:00', end: '17:00', dur: 240 }
    ]
  );
  assert.equal(result.totalFreeMinutes, 375);
});

test('omits gaps smaller than minGapMinutes', () => {
  const result = buildDayTimeline({
    workWindow: { start: 540, end: 660 }, // 09:00 - 11:00
    appointments: [
      { timeSlot: '09:00', duration: 45, status: 'confirmed' },
      { timeSlot: '09:55', duration: 65, status: 'confirmed' }
    ],
    timeOff: [],
    minGapMinutes: 15
  });

  assert.equal(result.items.filter((item) => item.type === 'free').length, 0);
  assert.equal(result.totalFreeMinutes, 0);
});

test('merges overlapping appointments and partial-day time off cleanly without false gaps', () => {
  const result = buildDayTimeline({
    workWindow: { start: 540, end: 840 }, // 09:00 - 14:00
    appointments: [
      { timeSlot: '09:30', duration: 60, status: 'confirmed' },
      { timeSlot: '10:00', duration: 90, status: 'confirmed' }
    ],
    timeOff: [
      {
        id: 1,
        staffId: 1,
        startDate: '2026-12-03',
        endDate: '2026-12-03',
        startTime: '11:00',
        endTime: '12:30',
        employeeName: 'Cyrus'
      }
    ]
  });

  const freeBlocks = result.items.filter((item) => item.type === 'free');
  assert.deepEqual(
    freeBlocks.map((b) => ({ start: b.startTime, end: b.endTime, dur: b.durationMinutes })),
    [
      { start: '09:00', end: '09:30', dur: 30 },
      { start: '12:30', end: '14:00', dur: 90 }
    ]
  );
});

test('full-day time off produces zero free blocks', () => {
  const result = buildDayTimeline({
    workWindow: { start: 540, end: 1020 },
    appointments: [],
    timeOff: [
      {
        id: 2,
        staffId: 1,
        startDate: '2026-12-03',
        endDate: '2026-12-03',
        startTime: null,
        endTime: null,
        employeeName: 'Cyrus'
      }
    ]
  });

  assert.equal(result.fullDayTimeOff.length, 1);
  assert.equal(result.items.filter((item) => item.type === 'free').length, 0);
  assert.equal(result.totalFreeMinutes, 0);
});

test('cancelled appointments do not block free time', () => {
  const result = buildDayTimeline({
    workWindow: { start: 540, end: 660 }, // 09:00 - 11:00
    appointments: [
      { timeSlot: '09:30', duration: 60, status: 'cancelled' }
    ],
    timeOff: []
  });

  const freeBlocks = result.items.filter((item) => item.type === 'free');
  assert.deepEqual(
    freeBlocks.map((b) => ({ start: b.startTime, end: b.endTime, dur: b.durationMinutes })),
    [{ start: '09:00', end: '11:00', dur: 120 }]
  );
});

test('getEffectiveWorkWindow clamps staff schedule within business opening hours', () => {
  const window = getEffectiveWorkWindow(
    1,
    [{ dayOfWeek: 1, openTime: '09:00', closeTime: '20:00' }],
    [{ staffId: 3, dayOfWeek: 1, openTime: '10:00', closeTime: '18:00' }],
    3
  );
  assert.deepEqual(window, { start: 600, end: 1080 });
  assert.equal(
    getEffectiveWorkWindow(7, [{ dayOfWeek: 1, openTime: '09:00', closeTime: '20:00' }], [], null),
    null
  );
});

test('full-day and partial-day shop closures suppress or block free time', () => {
  const fullClosed = buildDayTimeline({
    workWindow: { start: 540, end: 1020 },
    appointments: [],
    timeOff: [],
    shopClosures: [{ id: 1, startDate: '2026-12-25', endDate: '2026-12-25', startTime: null, endTime: null, reason: 'Kerst' }]
  });
  assert.equal(fullClosed.fullDayShopClosures.length, 1);
  assert.equal(fullClosed.totalFreeMinutes, 0);

  const partialClosed = buildDayTimeline({
    workWindow: { start: 540, end: 840 }, // 09:00 - 14:00
    appointments: [],
    timeOff: [],
    shopClosures: [{ id: 2, startDate: '2026-12-24', endDate: '2026-12-24', startTime: '11:00', endTime: '14:00', reason: 'Vroeg dicht' }]
  });
  const freeBlocks = partialClosed.items.filter((i) => i.type === 'free');
  assert.deepEqual(
    freeBlocks.map((b) => ({ start: b.startTime, end: b.endTime, dur: b.durationMinutes })),
    [{ start: '09:00', end: '11:00', dur: 120 }]
  );
  assert.equal(partialClosed.items.filter((i) => i.type === 'shop_closure').length, 1);
});

test('buildMultiBarberDayTimeline calculates free slots per barber independently', () => {
  const result = buildMultiBarberDayTimeline({
    dayOfWeek: 2,
    staff: [
      { id: 1, displayName: 'Cyrus' },
      { id: 2, displayName: 'Daan' }
    ],
    openingHours: [{ dayOfWeek: 2, openTime: '09:00', closeTime: '17:00' }],
    staffSchedules: [
      { staffId: 1, dayOfWeek: 2, openTime: '09:00', closeTime: '17:00' },
      { staffId: 2, dayOfWeek: 2, openTime: '10:00', closeTime: '16:00' }
    ],
    appointments: [
      { timeSlot: '10:00', duration: 45, status: 'confirmed', staffId: 1 }
    ],
    timeOff: []
  });

  const freeByStaff = (id: number) =>
    result.items
      .filter((item) => item.type === 'free' && item.staffId === id)
      .map((b) => ({ start: b.startTime, end: b.endTime, barberName: b.barberName }));

  assert.deepEqual(freeByStaff(1), [
    { start: '09:00', end: '10:00', barberName: 'Cyrus' },
    { start: '10:45', end: '17:00', barberName: 'Cyrus' }
  ]);
  assert.deepEqual(freeByStaff(2), [
    { start: '10:00', end: '16:00', barberName: 'Daan' }
  ]);
});

test('buildMultiBarberDayTimeline suppresses free slots only for the barber with full-day or partial-day time off', () => {
  const baseParams = {
    dayOfWeek: 3,
    staff: [
      { id: 1, displayName: 'Cyrus' },
      { id: 2, displayName: 'Daan' }
    ],
    openingHours: [{ dayOfWeek: 3, openTime: '09:00', closeTime: '17:00' }],
    staffSchedules: [
      { staffId: 1, dayOfWeek: 3, openTime: '09:00', closeTime: '17:00' },
      { staffId: 2, dayOfWeek: 3, openTime: '09:00', closeTime: '17:00' }
    ],
    appointments: []
  };

  const fullOff = buildMultiBarberDayTimeline({
    ...baseParams,
    timeOff: [{ id: 1, staffId: 1, startDate: '2026-12-09', endDate: '2026-12-09', startTime: null, endTime: null, employeeName: 'Cyrus' }]
  });
  assert.equal(fullOff.items.filter((i) => i.type === 'free' && i.staffId === 1).length, 0);
  assert.deepEqual(
    fullOff.items.filter((i) => i.type === 'free' && i.staffId === 2).map((b) => [b.startTime, b.endTime]),
    [['09:00', '17:00']]
  );

  const partialOff = buildMultiBarberDayTimeline({
    ...baseParams,
    timeOff: [{ id: 2, staffId: 1, startDate: '2026-12-09', endDate: '2026-12-09', startTime: '11:00', endTime: '13:00', employeeName: 'Cyrus' }]
  });
  assert.deepEqual(
    partialOff.items.filter((i) => i.type === 'free' && i.staffId === 1).map((b) => [b.startTime, b.endTime]),
    [['09:00', '11:00'], ['13:00', '17:00']]
  );
  assert.deepEqual(
    partialOff.items.filter((i) => i.type === 'free' && i.staffId === 2).map((b) => [b.startTime, b.endTime]),
    [['09:00', '17:00']]
  );
});

test('buildMultiBarberDayTimeline respects shared shop closures and unscheduled days per barber', () => {
  const closedAllDay = buildMultiBarberDayTimeline({
    dayOfWeek: 1,
    staff: [
      { id: 1, displayName: 'Cyrus' },
      { id: 2, displayName: 'Karim' }
    ],
    openingHours: [{ dayOfWeek: 1, openTime: '09:00', closeTime: '17:00' }],
    staffSchedules: [
      { staffId: 1, dayOfWeek: 1, openTime: '09:00', closeTime: '17:00' }
      // Karim has no schedule on Monday
    ],
    appointments: [],
    timeOff: [],
    shopClosures: [{ id: 1, startDate: '2026-12-14', endDate: '2026-12-14', startTime: null, endTime: null, reason: 'Dicht' }]
  });
  assert.equal(closedAllDay.items.filter((i) => i.type === 'free').length, 0);

  const partialClosureAndOffDay = buildMultiBarberDayTimeline({
    dayOfWeek: 1,
    staff: [
      { id: 1, displayName: 'Cyrus' },
      { id: 2, displayName: 'Karim' }
    ],
    openingHours: [{ dayOfWeek: 1, openTime: '09:00', closeTime: '17:00' }],
    staffSchedules: [
      { staffId: 1, dayOfWeek: 1, openTime: '09:00', closeTime: '17:00' }
    ],
    appointments: [],
    timeOff: [],
    shopClosures: [{ id: 2, startDate: '2026-12-14', endDate: '2026-12-14', startTime: '14:00', endTime: '17:00', reason: 'Teamuitje' }]
  });
  assert.deepEqual(
    partialClosureAndOffDay.items.filter((i) => i.type === 'free' && i.staffId === 1).map((b) => [b.startTime, b.endTime]),
    [['09:00', '14:00']]
  );
  assert.equal(partialClosureAndOffDay.items.filter((i) => i.type === 'free' && i.staffId === 2).length, 0);
});

test('groupConsecutiveFreeSlots bundles consecutive free blocks while preserving boundaries', () => {
  const entries = groupConsecutiveFreeSlots([
    { type: 'free', startMinutes: 540, endMinutes: 600, startTime: '09:00', endTime: '10:00', durationMinutes: 60, staffId: 1, barberName: 'Owner' },
    { type: 'free', startMinutes: 570, endMinutes: 660, startTime: '09:30', endTime: '11:00', durationMinutes: 90, staffId: 2, barberName: 'Daan Vermeer' },
    { type: 'appointment', startMinutes: 600, endMinutes: 645, appointment: { id: 1 } },
    { type: 'free', startMinutes: 645, endMinutes: 720, startTime: '10:45', endTime: '12:00', durationMinutes: 75, staffId: 1, barberName: 'Owner' }
  ]);

  assert.equal(entries.length, 3);
  assert.equal(entries[0].type, 'free_group');
  if (entries[0].type === 'free_group') {
    assert.equal(entries[0].slots.length, 2);
  }
  assert.equal(entries[1].type, 'appointment');
  assert.equal(entries[2].type, 'free_group');
  if (entries[2].type === 'free_group') {
    assert.equal(entries[2].slots.length, 1);
  }
});

test('buildBarberShortNames uses unique first names and disambiguates duplicates', () => {
  const unique = buildBarberShortNames([
    { id: 1, displayName: 'Owner' },
    { id: 2, displayName: 'Daan Vermeer' },
    { id: 3, displayName: 'Karim El Amrani' }
  ]);
  assert.equal(unique.get(1), 'Owner');
  assert.equal(unique.get(2), 'Daan');
  assert.equal(unique.get(3), 'Karim');

  const duplicates = buildBarberShortNames([
    { id: 1, displayName: 'Jan Bakker' },
    { id: 2, displayName: 'jan smit' },
    { id: 3, displayName: 'Karim El Amrani' }
  ]);
  assert.equal(duplicates.get(1), 'Jan B.');
  assert.equal(duplicates.get(2), 'jan S.');
  assert.equal(duplicates.get(3), 'Karim');
});
