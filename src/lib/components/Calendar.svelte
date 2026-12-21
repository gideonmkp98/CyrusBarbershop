<script lang="ts">
  interface CalendarDay {
    empty?: boolean;
    day?: number;
    date?: Date;
    disabled?: boolean;
    selected?: boolean;
    fullyBooked?: boolean;
  }

  let {
    calMonth,
    calYear,
    selectedDate,
    selectDay,
    changeMonth,
    selectedStaffId
  }: {
    calMonth: number;
    calYear: number;
    selectedDate: Date | null;
    selectDay: (day: CalendarDay) => void;
    changeMonth: (dir: number) => void;
    selectedStaffId: number | null;
  } = $props();

  let calMonthYear = $derived(new Date(calYear, calMonth).toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' }).toUpperCase());

  type ShopClosure = {
    id: number;
    startDate: string;
    endDate: string;
    startTime: string | null;
    endTime: string | null;
    reason: string | null;
  };

  // Track which days the selected barber works (1=Mon, 7=Sun)
  let workingDays = $state<Set<number>>(new Set([1, 2, 3, 4, 5, 6])); // Default: Mon-Sat
  let businessWorkingDays = $state<Set<number>>(new Set([1, 2, 3, 4, 5, 6])); // Default: Mon-Sat
  let shopClosures = $state<ShopClosure[]>([]);
  let loadingWorkingDays = $state(false);

  // Track fully booked days when "no preference" is selected
  let fullyBookedDays = $state<Set<string>>(new Set());
  const maxBookingWeeks = 10;

  $effect(() => {
    fetchBusinessWorkingDays();
  });

  // Fetch staff schedule when barber selection changes
  $effect(() => {
    const currentBusinessWorkingDays = businessWorkingDays;

    if (selectedStaffId !== null && selectedStaffId !== undefined) {
      fetchWorkingDays(selectedStaffId, currentBusinessWorkingDays);
      fullyBookedDays = new Set(); // Reset fully booked days when specific barber selected
    } else {
      // No barber selected - fetch combined availability for the visible month
      workingDays = new Set(currentBusinessWorkingDays);
      fetchFullyBookedDays(calMonth, calYear);
    }
  });

  // Refetch fully booked days when month/year changes (only in "no preference" mode)
  $effect(() => {
    if (selectedStaffId === null) {
      fetchFullyBookedDays(calMonth, calYear);
    }
  });

  async function fetchBusinessWorkingDays() {
    try {
      const res = await fetch('/api/opening-hours');
      if (res.ok) {
        const data = await res.json();
        const openDays = (data.hours || [])
          .filter((h: any) => h.isActive)
          .map((h: any) => h.dayOfWeek);

        businessWorkingDays = new Set(openDays.length > 0 ? openDays : []);
        shopClosures = data.closures || [];

        if (selectedStaffId === null) {
          workingDays = new Set(businessWorkingDays);
        }
      }
    } catch {
      businessWorkingDays = new Set([1, 2, 3, 4, 5, 6]);
    }
  }

  async function fetchWorkingDays(staffId: number, openBusinessDays: Set<number> = businessWorkingDays) {
    loadingWorkingDays = true;
    try {
      const res = await fetch(`/api/staff-schedules/${staffId}`);
      if (res.ok) {
        const data = await res.json();
        const staffDays = data.workingDays || [1, 2, 3, 4, 5, 6];
        workingDays = new Set(staffDays.filter((day: number) => openBusinessDays.has(day)));
      }
    } catch {
      workingDays = new Set([1, 2, 3, 4, 5, 6]);
    }
    loadingWorkingDays = false;
  }

  async function fetchFullyBookedDays(month: number, year: number) {
    // Check all days in the month for combined availability
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const bookedDays = new Set<string>();

    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d);
      const dayOfWeek = date.getDay() === 0 ? 7 : date.getDay();

      const today = new Date();
      const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const maxBookingDate = new Date(startOfToday);
      maxBookingDate.setDate(maxBookingDate.getDate() + maxBookingWeeks * 7);

      if (date < startOfToday || date > maxBookingDate) {
        continue;
      }
      if (!businessWorkingDays.has(dayOfWeek)) {
        continue;
      }

      // Check if any barber is available on this day
      const yearStr = year;
      const monthStr = String(month + 1).padStart(2, '0');
      const dayStr = String(d).padStart(2, '0');
      const dateStr = `${yearStr}-${monthStr}-${dayStr}`;

      const isShopClosedFullDay = shopClosures.some(
        (c) => !c.startTime && !c.endTime && c.startDate <= dateStr && c.endDate >= dateStr
      );
      if (isShopClosedFullDay) {
        continue;
      }

      try {
        const res = await fetch(`/api/availability?date=${dateStr}&allBarbers=true`);
        if (res.ok) {
          const data = await res.json();
          const hasAvailability = data.slots?.some((s: any) => s.available);
          if (!hasAvailability) {
            bookedDays.add(dateStr);
          }
        }
      } catch {
        // On error, don't mark as fully booked - let user try
      }
    }

    fullyBookedDays = bookedDays;
  }

  let calendarDays = $derived(buildCalendarDays(calMonth, calYear, selectedDate, workingDays, fullyBookedDays, selectedStaffId, shopClosures));

  let monthClosures = $derived.by(() => {
    const monthStart = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(calYear, calMonth + 1, 0).getDate();
    const monthEnd = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return shopClosures.filter((c) => c.startDate <= monthEnd && c.endDate >= monthStart);
  });

  function formatClosureLabel(c: ShopClosure): string {
    const fmt = (value: string) =>
      new Date(`${value}T00:00:00`).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
    const when = c.startDate === c.endDate ? fmt(c.startDate) : `${fmt(c.startDate)} – ${fmt(c.endDate)}`;
    const timePart = c.startTime && c.endTime ? ` (${c.startTime.slice(0, 5)}–${c.endTime.slice(0, 5)})` : '';
    const reasonPart = c.reason ? ` – ${c.reason}` : '';
    return `${when}${timePart}${reasonPart}`;
  }

  function buildCalendarDays(
    month: number,
    year: number,
    selDate: Date | null,
    workingDaysSet: Set<number>,
    fullyBookedSet: Set<string>,
    staffId: number | null,
    closuresList: ShopClosure[]
  ): CalendarDay[] {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const maxBookingDate = new Date(startOfToday);
    maxBookingDate.setDate(maxBookingDate.getDate() + maxBookingWeeks * 7);
    const startDay = firstDay === 0 ? 6 : firstDay - 1;
    const days: CalendarDay[] = [];
    for (let i = 0; i < startDay; i++) days.push({ empty: true });
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d);
      const isPast = date < startOfToday;
      const isBeyondBookingWindow = date > maxBookingDate;
      const dayOfWeek = date.getDay() === 0 ? 7 : date.getDay(); // Convert Sun from 0 to 7
      const isNotWorkingDay = !workingDaysSet.has(dayOfWeek);

      // Check if fully booked (only for "no preference" mode)
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isFullyBooked = staffId === null && fullyBookedSet.has(dateStr);
      const isShopClosed = closuresList.some(
        (c) => !c.startTime && !c.endTime && c.startDate <= dateStr && c.endDate >= dateStr
      );

      days.push({
        day: d,
        date,
        disabled: isPast || isBeyondBookingWindow || isNotWorkingDay || isFullyBooked || isShopClosed,
        selected: selDate !== null && selDate.getDate() === d && selDate.getMonth() === month && selDate.getFullYear() === year,
        fullyBooked: isFullyBooked
      });
    }
    return days;
  }

  const dayLabels = ['MA', 'DI', 'WO', 'DO', 'VR', 'ZA', 'ZO'];
</script>

<div class="bg-surface-low p-4 sm:p-6 border border-white/5">
  <div class="flex justify-between items-center mb-6">
    <span class="font-body text-label">{calMonthYear}</span>
    <div class="flex gap-1">
      <button type="button" aria-label="Vorige maand" onclick={() => changeMonth(-1)} class="w-10 h-10 flex items-center justify-center text-bone-warm hover:text-gold-500 transition-colors text-lg">&larr;</button>
      <button type="button" aria-label="Volgende maand" onclick={() => changeMonth(1)} class="w-10 h-10 flex items-center justify-center text-bone-warm hover:text-gold-500 transition-colors text-lg">&rarr;</button>
    </div>
  </div>
  <div class="grid grid-cols-7 gap-1 text-center mb-3">
    {#each dayLabels as label}
      <span class="text-caption text-bone-muted">{label}</span>
    {/each}
  </div>
  <div class="grid grid-cols-7 gap-1">
    {#each calendarDays as day}
      {#if day.empty}
        <div class="cal-day empty"></div>
      {:else}
        <div
          class="cal-day"
          class:disabled={day.disabled}
          class:selected={day.selected}
          role="button"
          tabindex={day.disabled ? -1 : 0}
          aria-disabled={day.disabled}
          onclick={() => selectDay(day)}
          onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && selectDay(day)}
        >
          {day.day}
        </div>
      {/if}
    {/each}
  </div>
  {#if monthClosures.length > 0}
    <div class="mt-4 pt-3 border-t border-white/5 space-y-1">
      <span class="block font-body text-[11px] uppercase tracking-wider text-gold-500">Afwijkende openingstijden</span>
      {#each monthClosures as closure (closure.id)}
        <p class="font-body text-xs text-bone-muted">{formatClosureLabel(closure)}</p>
      {/each}
    </div>
  {/if}
</div>

<style>
  .cal-day.disabled {
    opacity: 0.3;
    cursor: not-allowed;
    background: rgba(0, 0, 0, 0.2) !important;
  }

</style>
