<script lang="ts">
  import {
    buildBarberShortNames,
    buildDayTimeline,
    buildMultiBarberDayTimeline,
    formatDurationDutch,
    getEffectiveWorkWindow,
    groupConsecutiveFreeSlots,
    minutesToTime,
    type CalendarShopClosure,
    type StaffScheduleEntry,
    type WorkHours
  } from '$lib/utils/calendar-gaps';

  interface Appointment {
    id: number;
    date: Date | string;
    timeSlot: string;
    duration?: number | null;
    clientName: string;
    clientEmail: string | null;
    serviceName: string;
    status: string;
    barberName: string | null;
    staffId: number | null;
  }

  interface Props {
    appointments: Appointment[];
    staff: { id: number; displayName: string }[];
    timeOff?: { id: number; staffId: number; startDate: string; endDate: string; startTime?: string | null; endTime?: string | null; reason?: string | null; employeeName: string }[];
    shopClosures?: CalendarShopClosure[];
    openingHours?: WorkHours[];
    staffSchedules?: StaffScheduleEntry[];
    activeStaffId?: number | null;
    showFreeSlots?: boolean;
    onSelect: (appt: Appointment) => void;
    onStatusChange: (id: number, status: string) => void;
    onWeekChange?: (start: string, end: string) => void;
    onSelectFreeSlot?: (slot: { date: string; startTime: string; staffId: number | null }) => void;
    isLoading?: boolean;
  }

  let {
    appointments,
    staff,
    timeOff = [],
    shopClosures = [],
    openingHours = [],
    staffSchedules = [],
    activeStaffId = null,
    showFreeSlots = true,
    onSelect,
    onStatusChange,
    onWeekChange,
    onSelectFreeSlot,
    isLoading = false
  }: Props = $props();

  // Tooltip state
  let tooltipText = $state('');
  let tooltipVisible = $state(false);
  let tooltipPosition = $state({ x: 0, y: 0 });

  function showTooltip(e: MouseEvent, text: string) {
    const rect = (e.target as HTMLElement).getBoundingClientRect();
    tooltipPosition = {
      x: rect.left + rect.width / 2,
      y: rect.top - 8
    };
    tooltipText = text;
    tooltipVisible = true;
  }

  function hideTooltip() {
    tooltipVisible = false;
  }

  // Week navigation
  let currentWeekStart = $state(getMonday(new Date()));

  function getMonday(d: Date): Date {
    const date = new Date(d);
    const day = date.getDay();
    const diff = date.getDate() - day + (day === 0 ? -6 : 1);
    return new Date(date.setDate(diff));
  }

  function addDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
  }

  function formatDateKey(d: Date | string): string {
    const date = d instanceof Date ? d : new Date(d);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d_ = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d_}`;
  }

  function isSameDay(a: Date | string, b: Date): boolean {
    return formatDateKey(a) === formatDateKey(b);
  }

  const dayNames = ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo'];

  const barberDotColors = [
    'bg-gold-400',
    'bg-sky-400',
    'bg-violet-400',
    'bg-rose-400',
    'bg-teal-400',
    'bg-orange-400'
  ];

  let barberShortNames = $derived(buildBarberShortNames(staff));
  let barberColorMap = $derived(
    new Map(staff.map((member, index) => [member.id, barberDotColors[index % barberDotColors.length]]))
  );

  function getBarberDotClass(staffId: number | null | undefined): string {
    if (staffId == null) return 'bg-emerald-400';
    return barberColorMap.get(staffId) ?? 'bg-emerald-400';
  }

  function getBarberShortLabel(staffId: number | null | undefined, fallbackName: string | null | undefined): string {
    if (staffId != null) {
      const short = barberShortNames.get(staffId);
      if (short) return short;
    }
    return fallbackName?.trim().split(/\s+/)[0] ?? '';
  }

  let weekDays = $derived(
    Array.from({ length: 7 }, (_, i) => {
      const date = addDays(currentWeekStart, i);
      const dateKey = formatDateKey(date);
      const dayOfWeek = date.getDay() === 0 ? 7 : date.getDay();
      const dayAppointments = appointments
        .filter(a => isSameDay(a.date, date))
        .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
      const dayTimeOff = timeOff.filter((entry) => entry.startDate <= dateKey && entry.endDate >= dateKey);
      const dayShopClosures = shopClosures.filter((c) => c.startDate <= dateKey && c.endDate >= dateKey);
      const scopedTimeOff = activeStaffId !== null
        ? dayTimeOff.filter((entry) => entry.staffId === activeStaffId)
        : dayTimeOff;
      const workWindow = activeStaffId !== null
        ? getEffectiveWorkWindow(dayOfWeek, openingHours, staffSchedules, activeStaffId)
        : null;
      const timeline = activeStaffId !== null
        ? buildDayTimeline({
            workWindow,
            appointments: dayAppointments,
            timeOff: scopedTimeOff,
            shopClosures: dayShopClosures,
            showFreeSlots
          })
        : buildMultiBarberDayTimeline({
            dayOfWeek,
            staff,
            openingHours,
            staffSchedules,
            appointments: dayAppointments,
            timeOff: dayTimeOff,
            shopClosures: dayShopClosures,
            showFreeSlots
          });
      return {
        date,
        dateKey,
        dayName: dayNames[i],
        workWindow: activeStaffId !== null ? workWindow : (timeline as { workWindow: { start: number; end: number } | null }).workWindow,
        fullDayTimeOff: timeline.fullDayTimeOff,
        fullDayShopClosures: timeline.fullDayShopClosures,
        entries: groupConsecutiveFreeSlots(timeline.items)
      };
    })
  );

  const statusColors: Record<string, string> = {
    confirmed: 'border-l-gold-500',
    completed: 'border-l-green-500',
    cancelled: 'border-l-red-400 opacity-50',
    no_show: 'border-l-bone-muted opacity-60'
  };

  const statusBg: Record<string, string> = {
    confirmed: 'bg-gold-500/10',
    completed: 'bg-green-500/10',
    cancelled: 'bg-red-500/5',
    no_show: 'bg-bone-muted/5'
  };

  function prevWeek() {
    currentWeekStart = addDays(currentWeekStart, -7);
    emitWeekChange();
  }

  function nextWeek() {
    currentWeekStart = addDays(currentWeekStart, 7);
    emitWeekChange();
  }

  function goToday() {
    currentWeekStart = getMonday(new Date());
    emitWeekChange();
  }

  function emitWeekChange() {
    if (!onWeekChange) return;
    const start = formatDateKey(currentWeekStart);
    const end = formatDateKey(addDays(currentWeekStart, 6));
    onWeekChange(start, end);
  }

  function formatDisplayDate(date: Date): string {
    return date.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
  }

  function isToday(date: Date): boolean {
    return formatDateKey(date) === formatDateKey(new Date());
  }
</script>

<div class="space-y-4">
  <!-- Week navigation -->
  <div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex items-center gap-2">
      <button
        onclick={prevWeek}
        disabled={isLoading}
        onmouseenter={(e) => showTooltip(e, 'Vorige week')}
        onmouseleave={hideTooltip}
        class="px-3 py-1.5 bg-surface-base border border-white/10 text-bone hover:border-gold-500 transition-colors text-sm font-body disabled:opacity-40"
      >
        ←
      </button>
      <button
        onclick={goToday}
        disabled={isLoading}
        onmouseenter={(e) => showTooltip(e, 'Ga naar vandaag')}
        onmouseleave={hideTooltip}
        class="px-3 py-1.5 bg-surface-base border border-white/10 text-bone hover:border-gold-500 transition-colors text-sm font-body disabled:opacity-40"
      >
        Vandaag
      </button>
      <button
        onclick={nextWeek}
        disabled={isLoading}
        onmouseenter={(e) => showTooltip(e, 'Volgende week')}
        onmouseleave={hideTooltip}
        class="px-3 py-1.5 bg-surface-base border border-white/10 text-bone hover:border-gold-500 transition-colors text-sm font-body disabled:opacity-40"
      >
        →
      </button>
      {#if isLoading}
        <span class="text-xs text-bone-muted font-body animate-pulse">Laden...</span>
      {/if}
    </div>
    <span class="font-display text-subheading text-bone">
      {formatDisplayDate(weekDays[0].date)} – {formatDisplayDate(weekDays[6].date)}
    </span>
  </div>

  <!-- Calendar grid: horizontally scrollable on narrow screens so the
       7-day columns stay usable instead of collapsing -->
  <div class="overflow-x-auto -mx-1 px-1">
    <div class="grid grid-cols-7 gap-2 min-w-[680px]">
    {#each weekDays as { date, dateKey, dayName, workWindow, fullDayTimeOff, fullDayShopClosures, entries }}
      <div class="min-h-[400px] bg-surface-base border border-white/5 flex flex-col">
        <!-- Day header -->
        <div class="p-3 border-b border-white/5 text-center {isToday(date) ? 'bg-gold-500/10' : ''}">
          <div class="font-body text-label text-bone-muted uppercase">{dayName}</div>
          <div class="font-display text-body text-bone mt-1">{date.getDate()}</div>
        </div>

        <!-- Appointments & free slots -->
        <div class="flex-1 p-2 space-y-2 overflow-y-auto">
          {#each fullDayShopClosures as closure (closure.id)}
            <div class="border border-red-400/25 bg-red-500/10 p-2">
              <div class="font-body text-[11px] uppercase text-red-300">Zaak gesloten</div>
              {#if closure.reason}<div class="mt-0.5 truncate font-body text-[11px] text-bone-muted">{closure.reason}</div>{/if}
            </div>
          {/each}

          {#each fullDayTimeOff as entry (entry.id)}
            <div class="border border-amber-400/20 bg-amber-400/8 p-2">
              <div class="font-body text-[11px] uppercase text-amber-300">Afwezig</div>
              <div class="mt-0.5 truncate font-body text-xs text-bone">{entry.employeeName}</div>
              {#if entry.reason}<div class="truncate font-body text-[11px] text-bone-muted">{entry.reason}</div>{/if}
            </div>
          {/each}

          {#if fullDayShopClosures.length === 0 && fullDayTimeOff.length === 0 && entries.length === 0}
            <div class="text-center py-8 text-bone-muted/40 text-xs font-body">
              {workWindow ? 'Geen afspraken' : 'Gesloten'}
            </div>
          {:else}
            {#each entries as item}
              {#if item.type === 'appointment'}
                {@const appt = item.appointment}
                <button
                  onclick={() => onSelect(appt)}
                  class="w-full text-left p-2 border-l-2 {statusColors[appt.status] || 'border-l-bone-muted'} {statusBg[appt.status] || 'bg-surface-low'} hover:brightness-110 transition-all"
                >
                  <div class="font-body text-label text-gold-500 tabular-nums">
                    {minutesToTime(item.startMinutes)} – {minutesToTime(item.endMinutes)}
                  </div>
                  <div class="font-body text-sm text-bone truncate">{appt.clientName}</div>
                  <div class="font-body text-xs text-bone-muted truncate">{appt.serviceName}</div>
                  {#if appt.barberName}
                    <div class="flex items-center gap-1.5 font-body text-xs text-gold-300/70 mt-1 min-w-0">
                      <span class="w-1.5 h-1.5 rounded-full shrink-0 {getBarberDotClass(appt.staffId)}"></span>
                      <span class="truncate">{getBarberShortLabel(appt.staffId, appt.barberName)}</span>
                    </div>
                  {/if}
                </button>
              {:else if item.type === 'shop_closure'}
                <div class="border border-red-400/25 bg-red-500/10 p-2">
                  <div class="font-body text-[11px] uppercase text-red-300 tabular-nums">
                    Gesloten · {item.closure.startTime?.slice(0, 5)} - {item.closure.endTime?.slice(0, 5)}
                  </div>
                  {#if item.closure.reason}<div class="mt-0.5 truncate font-body text-[11px] text-bone-muted">{item.closure.reason}</div>{/if}
                </div>
              {:else if item.type === 'time_off'}
                <div class="border border-amber-400/20 bg-amber-400/8 p-2">
                  <div class="font-body text-[11px] uppercase text-amber-300 tabular-nums">
                    Afwezig · {item.entry.startTime?.slice(0, 5)} - {item.entry.endTime?.slice(0, 5)}
                  </div>
                  <div class="mt-0.5 truncate font-body text-xs text-bone">{item.entry.employeeName}</div>
                  {#if item.entry.reason}<div class="truncate font-body text-[11px] text-bone-muted">{item.entry.reason}</div>{/if}
                </div>
              {:else if item.type === 'free_group'}
                {#if item.slots.length > 1}
                  <div class="border border-dashed border-emerald-400/25 bg-emerald-500/[0.04] divide-y divide-emerald-400/10">
                    <div class="px-2 py-0.5 text-[9px] font-body uppercase tracking-wider text-emerald-300/60">
                      Vrij
                    </div>
                    {#each item.slots as slot}
                      <button
                        type="button"
                        onclick={() => onSelectFreeSlot?.({ date: dateKey, startTime: slot.startTime, staffId: slot.staffId ?? activeStaffId })}
                        onmouseenter={(e) => showTooltip(e, slot.barberName ? `${slot.barberName} · ${formatDurationDutch(slot.durationMinutes)} vrij — klik om om ${slot.startTime} te plannen` : `Klik om afspraak om ${slot.startTime} te plannen`)}
                        onmouseleave={hideTooltip}
                        class="w-full text-left px-2 py-1 hover:bg-emerald-500/15 transition-colors flex items-center gap-1.5 min-w-0"
                      >
                        <span class="w-1.5 h-1.5 rounded-full shrink-0 {getBarberDotClass(slot.staffId)}"></span>
                        <span class="text-[11px] font-body text-emerald-100/90 truncate">
                          {getBarberShortLabel(slot.staffId, slot.barberName)}
                        </span>
                        <span class="text-[10px] font-body text-emerald-300/80 tabular-nums ml-auto shrink-0">
                          {slot.startTime}–{slot.endTime}
                        </span>
                      </button>
                    {/each}
                  </div>
                {:else if item.slots.length === 1}
                  {@const slot = item.slots[0]}
                  <button
                    type="button"
                    onclick={() => onSelectFreeSlot?.({ date: dateKey, startTime: slot.startTime, staffId: slot.staffId ?? activeStaffId })}
                    onmouseenter={(e) => showTooltip(e, slot.barberName ? `${slot.barberName} · ${formatDurationDutch(slot.durationMinutes)} vrij — klik om om ${slot.startTime} te plannen` : `Klik om afspraak om ${slot.startTime} te plannen`)}
                    onmouseleave={hideTooltip}
                    class="w-full text-left px-2 py-1 border border-dashed border-emerald-400/25 bg-emerald-500/[0.04] hover:border-emerald-400/50 hover:bg-emerald-500/10 transition-colors flex items-center gap-1.5 min-w-0"
                  >
                    {#if slot.barberName}
                      <span class="w-1.5 h-1.5 rounded-full shrink-0 {getBarberDotClass(slot.staffId)}"></span>
                      <span class="text-[11px] font-body text-emerald-100/90 truncate">
                        {getBarberShortLabel(slot.staffId, slot.barberName)}
                      </span>
                      <span class="text-[10px] font-body text-emerald-300/80 tabular-nums ml-auto shrink-0">
                        {slot.startTime}–{slot.endTime}
                      </span>
                    {:else}
                      <span class="text-[11px] font-body text-emerald-300/90 tabular-nums shrink-0">
                        {slot.startTime}–{slot.endTime}
                      </span>
                      <span class="text-[10px] font-body text-emerald-300/60 ml-auto truncate">
                        {formatDurationDutch(slot.durationMinutes)} vrij
                      </span>
                    {/if}
                  </button>
                {/if}
              {/if}
            {/each}
          {/if}
        </div>
      </div>
    {/each}
  </div>
  </div>

  <!-- Custom Tooltip -->
  {#if tooltipVisible}
    <div
      class="fixed px-3 py-1.5 bg-surface-base text-bone text-xs font-body whitespace-nowrap z-[100] pointer-events-none border border-white/10 shadow-xl"
      style="left: {tooltipPosition.x}px; top: {tooltipPosition.y}px; transform: translate(-50%, -100%);"
    >
      {tooltipText}
    </div>
  {/if}
</div>
