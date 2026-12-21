export type WorkHours = {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
};

export type StaffScheduleEntry = {
  staffId: number;
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
};

export type CalendarTimeOff = {
  id: number;
  staffId: number;
  startDate: string;
  endDate: string;
  startTime?: string | null;
  endTime?: string | null;
  reason?: string | null;
  employeeName: string;
};

export type CalendarShopClosure = {
  id: number;
  startDate: string;
  endDate: string;
  startTime?: string | null;
  endTime?: string | null;
  reason?: string | null;
};

export type FreeSlotBlock = {
  type: 'free';
  startMinutes: number;
  endMinutes: number;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  staffId?: number | null;
  barberName?: string | null;
};

export type TimelineItem<T> =
  | { type: 'appointment'; startMinutes: number; endMinutes: number; appointment: T }
  | { type: 'time_off'; startMinutes: number; endMinutes: number; entry: CalendarTimeOff }
  | { type: 'shop_closure'; startMinutes: number; endMinutes: number; closure: CalendarShopClosure }
  | FreeSlotBlock;

export type GroupedTimelineEntry<T> =
  | Exclude<TimelineItem<T>, FreeSlotBlock>
  | { type: 'free_group'; slots: FreeSlotBlock[] };

export function groupConsecutiveFreeSlots<T>(items: TimelineItem<T>[]): GroupedTimelineEntry<T>[] {
  const result: GroupedTimelineEntry<T>[] = [];
  let currentGroup: FreeSlotBlock[] = [];

  const flush = () => {
    if (currentGroup.length > 0) {
      result.push({ type: 'free_group', slots: currentGroup });
      currentGroup = [];
    }
  };

  for (const item of items) {
    if (item.type === 'free') {
      currentGroup.push(item);
    } else {
      flush();
      result.push(item);
    }
  }
  flush();

  return result;
}

export function buildBarberShortNames(
  staff: Array<{ id: number; displayName: string }>
): Map<number, string> {
  const firstNames = new Map<number, { first: string; rest: string[]; full: string }>();
  const counts = new Map<string, number>();

  for (const member of staff) {
    const full = member.displayName.trim();
    const parts = full.split(/\s+/).filter(Boolean);
    const first = parts[0] ?? full;
    const rest = parts.slice(1);
    const key = first.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
    firstNames.set(member.id, { first, rest, full });
  }

  const candidateNames = new Map<number, string>();
  const candidateCounts = new Map<string, number>();

  for (const member of staff) {
    const info = firstNames.get(member.id)!;
    const isDuplicateFirst = (counts.get(info.first.toLowerCase()) ?? 0) > 1;
    let label = info.first;
    if (isDuplicateFirst && info.rest.length > 0) {
      const lastInitial = info.rest[info.rest.length - 1][0]?.toUpperCase();
      if (lastInitial) {
        label = `${info.first} ${lastInitial}.`;
      }
    }
    candidateNames.set(member.id, label);
    const key = label.toLowerCase();
    candidateCounts.set(key, (candidateCounts.get(key) ?? 0) + 1);
  }

  const result = new Map<number, string>();
  for (const member of staff) {
    const label = candidateNames.get(member.id)!;
    const info = firstNames.get(member.id)!;
    if ((candidateCounts.get(label.toLowerCase()) ?? 0) > 1) {
      result.set(member.id, info.full);
    } else {
      result.set(member.id, label);
    }
  }
  return result;
}

export function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function minutesToTime(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function formatDurationDutch(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hrs} uur` : `${hrs}u ${rem}m`;
}

export function getEffectiveWorkWindow(
  dayOfWeek: number,
  openingHours: WorkHours[],
  staffSchedules: StaffScheduleEntry[],
  staffId: number | null
): { start: number; end: number } | null {
  const business = openingHours.find((h) => h.dayOfWeek === dayOfWeek);
  if (!business) return null;

  let start = timeToMinutes(business.openTime);
  let end = timeToMinutes(business.closeTime);

  if (staffId !== null) {
    const staff = staffSchedules.find((s) => s.staffId === staffId && s.dayOfWeek === dayOfWeek);
    if (!staff) return null;
    start = Math.max(start, timeToMinutes(staff.openTime));
    end = Math.min(end, timeToMinutes(staff.closeTime));
  }

  return start < end ? { start, end } : null;
}

function mergeIntervals(intervals: Array<{ start: number; end: number }>): Array<{ start: number; end: number }> {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1];
    const current = sorted[i];
    if (current.start <= last.end) {
      last.end = Math.max(last.end, current.end);
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
}

const ITEM_ORDER: Record<TimelineItem<unknown>['type'], number> = {
  free: 0,
  shop_closure: 1,
  time_off: 2,
  appointment: 3
};

function computeFreeBlocks(
  workWindow: { start: number; end: number },
  rawBusy: Array<{ start: number; end: number }>,
  minGapMinutes: number,
  extra: { staffId?: number | null; barberName?: string | null } = {}
): { blocks: FreeSlotBlock[]; totalFreeMinutes: number } {
  const clampedBusy = rawBusy
    .map((interval) => ({
      start: Math.max(workWindow.start, interval.start),
      end: Math.min(workWindow.end, interval.end)
    }))
    .filter((interval) => interval.end > interval.start);

  const mergedBusy = mergeIntervals(clampedBusy);
  const blocks: FreeSlotBlock[] = [];
  let totalFreeMinutes = 0;
  let cursor = workWindow.start;

  for (const busy of mergedBusy) {
    const gap = busy.start - cursor;
    if (gap >= minGapMinutes) {
      totalFreeMinutes += gap;
      blocks.push({
        type: 'free',
        startMinutes: cursor,
        endMinutes: busy.start,
        startTime: minutesToTime(cursor),
        endTime: minutesToTime(busy.start),
        durationMinutes: gap,
        ...extra
      });
    }
    cursor = Math.max(cursor, busy.end);
  }

  const tailGap = workWindow.end - cursor;
  if (tailGap >= minGapMinutes) {
    totalFreeMinutes += tailGap;
    blocks.push({
      type: 'free',
      startMinutes: cursor,
      endMinutes: workWindow.end,
      startTime: minutesToTime(cursor),
      endTime: minutesToTime(workWindow.end),
      durationMinutes: tailGap,
      ...extra
    });
  }

  return { blocks, totalFreeMinutes };
}

function splitDayBlocks<T extends { timeSlot: string; duration?: number | null; status: string }>(options: {
  appointments: T[];
  timeOff: CalendarTimeOff[];
  shopClosures: CalendarShopClosure[];
}) {
  const fullDayTimeOff: CalendarTimeOff[] = [];
  const partialDayTimeOff: CalendarTimeOff[] = [];
  const fullDayShopClosures: CalendarShopClosure[] = [];
  const partialDayShopClosures: CalendarShopClosure[] = [];

  for (const entry of options.timeOff) {
    if (entry.startTime && entry.endTime) {
      partialDayTimeOff.push(entry);
    } else {
      fullDayTimeOff.push(entry);
    }
  }

  for (const closure of options.shopClosures) {
    if (closure.startTime && closure.endTime) {
      partialDayShopClosures.push(closure);
    } else {
      fullDayShopClosures.push(closure);
    }
  }

  const items: TimelineItem<T>[] = [];
  const appointmentBusy: Array<{ appointment: T; start: number; end: number }> = [];
  const partialTimeOffBusy: Array<{ entry: CalendarTimeOff; start: number; end: number }> = [];
  const partialClosureBusy: Array<{ start: number; end: number }> = [];

  for (const appt of options.appointments) {
    const startMinutes = timeToMinutes(appt.timeSlot);
    const duration = appt.duration && appt.duration > 0 ? appt.duration : 30;
    const endMinutes = startMinutes + duration;
    items.push({ type: 'appointment', startMinutes, endMinutes, appointment: appt });
    if (appt.status !== 'cancelled') {
      appointmentBusy.push({ appointment: appt, start: startMinutes, end: endMinutes });
    }
  }

  for (const entry of partialDayTimeOff) {
    const startMinutes = timeToMinutes(entry.startTime!);
    const endMinutes = timeToMinutes(entry.endTime!);
    items.push({ type: 'time_off', startMinutes, endMinutes, entry });
    if (endMinutes > startMinutes) {
      partialTimeOffBusy.push({ entry, start: startMinutes, end: endMinutes });
    }
  }

  for (const closure of partialDayShopClosures) {
    const startMinutes = timeToMinutes(closure.startTime!);
    const endMinutes = timeToMinutes(closure.endTime!);
    items.push({ type: 'shop_closure', startMinutes, endMinutes, closure });
    if (endMinutes > startMinutes) {
      partialClosureBusy.push({ start: startMinutes, end: endMinutes });
    }
  }

  return {
    fullDayTimeOff,
    fullDayShopClosures,
    items,
    appointmentBusy,
    partialTimeOffBusy,
    partialClosureBusy
  };
}

function sortTimelineItems<T>(items: TimelineItem<T>[]): void {
  items.sort((a, b) => {
    if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
    if (ITEM_ORDER[a.type] !== ITEM_ORDER[b.type]) return ITEM_ORDER[a.type] - ITEM_ORDER[b.type];
    if (a.endMinutes !== b.endMinutes) return a.endMinutes - b.endMinutes;
    if (a.type === 'free' && b.type === 'free') {
      return (a.barberName ?? '').localeCompare(b.barberName ?? '');
    }
    return 0;
  });
}

export function buildDayTimeline<T extends { timeSlot: string; duration?: number | null; status: string }>(options: {
  workWindow: { start: number; end: number } | null;
  appointments: T[];
  timeOff: CalendarTimeOff[];
  shopClosures?: CalendarShopClosure[];
  showFreeSlots?: boolean;
  minGapMinutes?: number;
}): {
  fullDayTimeOff: CalendarTimeOff[];
  fullDayShopClosures: CalendarShopClosure[];
  items: TimelineItem<T>[];
  totalFreeMinutes: number;
} {
  const {
    workWindow,
    appointments,
    timeOff,
    shopClosures = [],
    showFreeSlots = true,
    minGapMinutes = 15
  } = options;

  const {
    fullDayTimeOff,
    fullDayShopClosures,
    items,
    appointmentBusy,
    partialTimeOffBusy,
    partialClosureBusy
  } = splitDayBlocks({ appointments, timeOff, shopClosures });

  let totalFreeMinutes = 0;

  if (showFreeSlots && workWindow && fullDayTimeOff.length === 0 && fullDayShopClosures.length === 0) {
    const rawBusy = [
      ...appointmentBusy.map(({ start, end }) => ({ start, end })),
      ...partialTimeOffBusy.map(({ start, end }) => ({ start, end })),
      ...partialClosureBusy
    ];
    const free = computeFreeBlocks(workWindow, rawBusy, minGapMinutes);
    totalFreeMinutes = free.totalFreeMinutes;
    items.push(...free.blocks);
  }

  sortTimelineItems(items);
  return { fullDayTimeOff, fullDayShopClosures, items, totalFreeMinutes };
}

export function buildMultiBarberDayTimeline<
  T extends { timeSlot: string; duration?: number | null; status: string; staffId?: number | null }
>(options: {
  dayOfWeek: number;
  staff: Array<{ id: number; displayName: string }>;
  openingHours: WorkHours[];
  staffSchedules: StaffScheduleEntry[];
  appointments: T[];
  timeOff: CalendarTimeOff[];
  shopClosures?: CalendarShopClosure[];
  showFreeSlots?: boolean;
  minGapMinutes?: number;
}): {
  workWindow: { start: number; end: number } | null;
  fullDayTimeOff: CalendarTimeOff[];
  fullDayShopClosures: CalendarShopClosure[];
  items: TimelineItem<T>[];
  totalFreeMinutes: number;
} {
  const {
    dayOfWeek,
    staff,
    openingHours,
    staffSchedules,
    appointments,
    timeOff,
    shopClosures = [],
    showFreeSlots = true,
    minGapMinutes = 15
  } = options;

  const shopWorkWindow = getEffectiveWorkWindow(dayOfWeek, openingHours, staffSchedules, null);
  if (staff.length === 0) {
    const single = buildDayTimeline({
      workWindow: shopWorkWindow,
      appointments,
      timeOff,
      shopClosures,
      showFreeSlots,
      minGapMinutes
    });
    return { workWindow: shopWorkWindow, ...single };
  }

  const {
    fullDayTimeOff,
    fullDayShopClosures,
    items,
    appointmentBusy,
    partialTimeOffBusy,
    partialClosureBusy
  } = splitDayBlocks({ appointments, timeOff, shopClosures });

  let totalFreeMinutes = 0;

  if (showFreeSlots && fullDayShopClosures.length === 0) {
    for (const member of staff) {
      const memberWindow = getEffectiveWorkWindow(dayOfWeek, openingHours, staffSchedules, member.id);
      if (!memberWindow) continue;

      const hasFullDayOff = fullDayTimeOff.some((entry) => entry.staffId === member.id);
      if (hasFullDayOff) continue;

      const memberBusy = [
        ...appointmentBusy
          .filter(({ appointment }) => appointment.staffId === member.id)
          .map(({ start, end }) => ({ start, end })),
        ...partialTimeOffBusy
          .filter(({ entry }) => entry.staffId === member.id)
          .map(({ start, end }) => ({ start, end })),
        ...partialClosureBusy
      ];

      const free = computeFreeBlocks(memberWindow, memberBusy, minGapMinutes, {
        staffId: member.id,
        barberName: member.displayName
      });
      totalFreeMinutes += free.totalFreeMinutes;
      items.push(...free.blocks);
    }
  }

  sortTimelineItems(items);
  return {
    workWindow: shopWorkWindow,
    fullDayTimeOff,
    fullDayShopClosures,
    items,
    totalFreeMinutes
  };
}
