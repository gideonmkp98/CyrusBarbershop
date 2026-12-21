<script lang="ts">
  import { onMount } from 'svelte';
  import { AlertTriangle, Check, Info, Minus, Plus, Repeat, X } from 'lucide-svelte';
  import {
    RECURRING_FREQUENCY_DESCRIPTIONS,
    RECURRING_FREQUENCY_LABELS,
    findNextOpenDate,
    formatBarberWorkingDays,
    generateRecurringDates,
    generateTimeOptions,
    type RecurringFrequency
  } from '$lib/utils/recurring';

  export type PlannerService = {
    id: number;
    name: string;
    price: string | number;
    duration: number;
    category: string;
  };

  export type PlannerStaff = {
    id: number;
    displayName: string;
    role: string;
  };

  export type PlannerOpeningHour = {
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
  };

  export type PlannerStaffSchedule = {
    staffId: number;
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
  };

  type RecurringOccurrence = {
    date: string;
    timeSlot: string;
    available: boolean;
    reason?: string;
    code?: string;
  };

  type Props = {
    clientId: number;
    services: PlannerService[];
    staff: PlannerStaff[];
    openingHours: PlannerOpeningHour[];
    staffSchedules: PlannerStaffSchedule[];
    defaultServiceId?: number | null;
    defaultStaffId?: number | null;
    onClose: () => void;
    onCreated: (result: { createdCount: number; skippedCount: number }) => void | Promise<void>;
  };

  let {
    clientId,
    services,
    staff,
    openingHours,
    staffSchedules,
    defaultServiceId = null,
    defaultStaffId = null,
    onClose,
    onCreated
  }: Props = $props();

  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  function toMinutes(value: string): number {
    const [h, m] = value.slice(0, 5).split(':').map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  }

  function formatDateDisplay(dateValue: string | null | undefined): string {
    if (!dateValue) return '—';
    const [year, month, day] = dateValue.split('-');
    if (!year || !month || !day) return dateValue;
    return `${day}-${month}-${year}`;
  }

  function formatPrice(value: string | number): string {
    const num = typeof value === 'number' ? value : Number.parseFloat(value);
    if (!Number.isFinite(num)) return '';
    return Number.isInteger(num) ? `€${num}` : `€${num.toFixed(2).replace('.', ',')}`;
  }

  function weekdayLabel(dateValue: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return '';
    return new Date(`${dateValue}T00:00:00`).toLocaleDateString('nl-NL', { weekday: 'short' });
  }

  function getOpenDaysForStaff(staffId: number | null): number[] {
    const shopOpenDays = new Set(openingHours.map((h) => h.dayOfWeek));
    if (!staffId) return Array.from(shopOpenDays).sort((a, b) => a - b);
    const barberDays = staffSchedules
      .filter((s) => s.staffId === staffId)
      .map((s) => s.dayOfWeek)
      .filter((day) => shopOpenDays.size === 0 || shopOpenDays.has(day));
    if (barberDays.length > 0) {
      return Array.from(new Set(barberDays)).sort((a, b) => a - b);
    }
    return Array.from(shopOpenDays).sort((a, b) => a - b);
  }

  const timeOptions = $derived.by(() => {
    if (openingHours.length === 0) {
      return generateTimeOptions(8 * 60, 21 * 60, 15);
    }
    const minOpen = Math.min(...openingHours.map((h) => toMinutes(h.openTime)));
    const maxClose = Math.max(...openingHours.map((h) => toMinutes(h.closeTime)));
    const opts = generateTimeOptions(minOpen, maxClose, 15);
    return opts.length > 0 ? opts : generateTimeOptions(8 * 60, 21 * 60, 15);
  });

  function resolveInitialServiceId(): number | null {
    if (defaultServiceId && services.some((s) => s.id === defaultServiceId)) {
      return defaultServiceId;
    }
    return services[0]?.id ?? null;
  }

  function resolveInitialStaffId(): number | null {
    if (defaultStaffId && staff.some((s) => s.id === defaultStaffId)) {
      return defaultStaffId;
    }
    return staff[0]?.id ?? null;
  }

  const initialStaffId = resolveInitialStaffId();
  const initialStartDate = findNextOpenDate(todayKey, getOpenDaysForStaff(initialStaffId));

  function resolveInitialTimeSlot(dateKey: string): string {
    const allOpts =
      openingHours.length > 0
        ? generateTimeOptions(
            Math.min(...openingHours.map((h) => toMinutes(h.openTime))),
            Math.max(...openingHours.map((h) => toMinutes(h.closeTime))),
            15
          )
        : generateTimeOptions(8 * 60, 21 * 60, 15);

    const currentMins = now.getHours() * 60 + now.getMinutes();
    const isValidOnDate = (slot: string) => dateKey > todayKey || toMinutes(slot) > currentMins;

    if (allOpts.includes('10:00') && isValidOnDate('10:00')) return '10:00';
    const nextValid = allOpts.find(isValidOnDate);
    return nextValid ?? allOpts[0] ?? '10:00';
  }

  let recServiceId = $state<number | null>(resolveInitialServiceId());
  let recStaffId = $state<number | null>(initialStaffId);
  let recFrequency = $state<RecurringFrequency>('monthly');
  let recStartDate = $state(initialStartDate);
  let recTimeSlot = $state(resolveInitialTimeSlot(initialStartDate));
  let recOccurrences = $state<number>(6);
  let recNotes = $state('');
  let userEditedDate = $state(false);

  let recPreview = $state<RecurringOccurrence[]>([]);
  let recAvailableCount = $state(0);
  let recConflictCount = $state(0);
  let loadingRecPreview = $state(false);
  let submittingRecurring = $state(false);
  let recError = $state('');

  let previewTimeout: ReturnType<typeof setTimeout> | null = null;
  let previewRequestId = 0;

  const selectedService = $derived(services.find((s) => s.id === recServiceId) ?? null);
  const selectedBarber = $derived(staff.find((s) => s.id === recStaffId) ?? null);
  const selectedBarberHoursLabel = $derived.by(() => {
    if (!recStaffId) return '';
    return formatBarberWorkingDays(staffSchedules.filter((s) => s.staffId === recStaffId));
  });

  const isOccurrenceCountValid = $derived(
    Number.isInteger(Number(recOccurrences)) && Number(recOccurrences) >= 2 && Number(recOccurrences) <= 26
  );

  const validOccurrenceCount = $derived(
    Math.min(26, Math.max(2, Math.floor(Number(recOccurrences) || 6)))
  );

  const calculatedEndDate = $derived.by(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(recStartDate) || !isOccurrenceCountValid) return null;
    try {
      const dates = generateRecurringDates(recStartDate, recFrequency, validOccurrenceCount);
      return dates[dates.length - 1] ?? null;
    } catch {
      return null;
    }
  });

  const canRenderForm = $derived(services.length > 0 && staff.length > 0);

  function scheduleRecurringPreview(immediate = false) {
    if (previewTimeout) clearTimeout(previewTimeout);
    if (!canRenderForm) return;
    if (immediate) {
      void fetchRecurringPreview();
      return;
    }
    previewTimeout = setTimeout(() => {
      void fetchRecurringPreview();
    }, 180);
  }

  function handleBarberChange() {
    if (!userEditedDate) {
      recStartDate = findNextOpenDate(todayKey, getOpenDaysForStaff(recStaffId));
    }
    scheduleRecurringPreview(true);
  }

  function handleDateInput() {
    userEditedDate = true;
    scheduleRecurringPreview(true);
  }

  function setOccurrenceCount(nextCount: number) {
    recOccurrences = Math.min(26, Math.max(2, Math.floor(nextCount)));
    scheduleRecurringPreview(true);
  }

  function handleOccurrenceInput() {
    if (!isOccurrenceCountValid) return;
    scheduleRecurringPreview(false);
  }

  function handleOccurrenceBlur() {
    const parsed = Number(recOccurrences);
    if (!Number.isFinite(parsed)) {
      recOccurrences = 6;
    } else {
      recOccurrences = Math.min(26, Math.max(2, Math.floor(parsed)));
    }
    scheduleRecurringPreview(true);
  }

  async function fetchRecurringPreview() {
    if (
      !recServiceId ||
      !recStaffId ||
      !/^\d{4}-\d{2}-\d{2}$/.test(recStartDate) ||
      !recTimeSlot ||
      !isOccurrenceCountValid
    ) {
      recPreview = [];
      recAvailableCount = 0;
      recConflictCount = 0;
      return;
    }

    const reqId = ++previewRequestId;
    loadingRecPreview = true;
    recError = '';
    try {
      const res = await fetch('/admin/api/recurring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId,
          serviceId: recServiceId,
          staffId: recStaffId,
          frequency: recFrequency,
          startDate: recStartDate,
          timeSlot: recTimeSlot,
          occurrences: Number(recOccurrences),
          notes: recNotes,
          dryRun: true
        })
      });
      if (reqId !== previewRequestId) return;
      const result = await res.json();
      if (!res.ok) {
        recError = result.error || 'Voorbeeld kon niet worden geladen.';
        recPreview = [];
        recAvailableCount = 0;
        recConflictCount = 0;
        return;
      }
      recPreview = result.occurrences ?? [];
      recAvailableCount = result.availableCount ?? 0;
      recConflictCount = result.conflictCount ?? 0;
    } catch {
      if (reqId === previewRequestId) {
        recError = 'Voorbeeld kon niet worden geladen.';
      }
    } finally {
      if (reqId === previewRequestId) {
        loadingRecPreview = false;
      }
    }
  }

  async function submitRecurring(event: Event) {
    event.preventDefault();
    if (!recServiceId || !recStaffId || !isOccurrenceCountValid) return;
    submittingRecurring = true;
    recError = '';
    try {
      const res = await fetch('/admin/api/recurring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId,
          serviceId: recServiceId,
          staffId: recStaffId,
          frequency: recFrequency,
          startDate: recStartDate,
          timeSlot: recTimeSlot,
          occurrences: Number(recOccurrences),
          notes: recNotes,
          dryRun: false,
          skipConflicts: true
        })
      });
      const result = await res.json();
      if (!res.ok) {
        recError = result.error || 'Vaste reeks kon niet worden ingepland.';
        if (Array.isArray(result.occurrences)) {
          recPreview = result.occurrences;
          recAvailableCount = result.availableCount ?? 0;
          recConflictCount = result.conflictCount ?? 0;
        }
        return;
      }
      await onCreated({
        createdCount: result.createdCount ?? recAvailableCount,
        skippedCount: result.skippedCount ?? 0
      });
    } catch {
      recError = 'Vaste reeks kon niet worden ingepland.';
    } finally {
      submittingRecurring = false;
    }
  }

  onMount(() => {
    if (canRenderForm) {
      void fetchRecurringPreview();
    }
    return () => {
      if (previewTimeout) clearTimeout(previewTimeout);
    };
  });
</script>

<form
  onsubmit={submitRecurring}
  class="border border-gold-500/25 bg-surface-low p-4 sm:p-5 space-y-4 overflow-hidden"
>
  <!-- Header -->
  <div class="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
    <div class="flex items-start gap-2.5 min-w-0">
      <div class="w-8 h-8 shrink-0 flex items-center justify-center border border-gold-500/30 bg-gold-500/10 text-gold-500">
        <Repeat size={15} />
      </div>
      <div class="min-w-0">
        <h3 class="font-display text-sm tracking-wide text-bone">Vaste reeks inplannen</h3>
        <p class="text-[11px] font-body text-bone-muted mt-0.5">
          Plan automatisch meerdere opeenvolgende afspraken voor deze klant.
        </p>
      </div>
    </div>
    <button
      type="button"
      onclick={onClose}
      aria-label="Reeksplanner sluiten"
      class="inline-flex items-center gap-1 px-2 py-1 text-xs font-body text-bone-muted hover:text-bone border border-transparent hover:border-white/10 transition-colors shrink-0"
    >
      <X size={14} />
      <span class="hidden sm:inline">Sluiten</span>
    </button>
  </div>

  {#if !canRenderForm}
    <div class="border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-body text-amber-200 flex items-start gap-2.5">
      <AlertTriangle size={16} class="shrink-0 mt-0.5 text-amber-300" />
      <div>
        <p class="font-medium text-amber-100">Kan geen vaste reeks inplannen</p>
        <p class="mt-0.5 text-amber-200/80">
          {services.length === 0
            ? 'Er zijn momenteel geen actieve behandelingen geconfigureerd.'
            : 'Er zijn momenteel geen actieve barbers beschikbaar om in te plannen.'}
        </p>
      </div>
    </div>
  {:else}
    <!-- Row 1: Treatment & Barber -->
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <label class="block min-w-0">
        <span class="mb-1.5 block text-[11px] font-body uppercase tracking-wider text-bone-muted">Behandeling</span>
        <select
          bind:value={recServiceId}
          onchange={() => scheduleRecurringPreview(true)}
          required
          class="w-full bg-surface-base border border-white/10 px-3 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500 [color-scheme:dark]"
        >
          {#each services as svc (svc.id)}
            <option value={svc.id}>
              {svc.name} · {svc.duration} min ({formatPrice(svc.price)})
            </option>
          {/each}
        </select>
      </label>

      <div class="min-w-0">
        <label class="block">
          <span class="mb-1.5 block text-[11px] font-body uppercase tracking-wider text-bone-muted">Barber</span>
          <select
            bind:value={recStaffId}
            onchange={handleBarberChange}
            required
            class="w-full bg-surface-base border border-white/10 px-3 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500 [color-scheme:dark]"
          >
            {#each staff as member (member.id)}
              <option value={member.id}>{member.displayName}</option>
            {/each}
          </select>
        </label>
        {#if selectedBarberHoursLabel}
          <p class="mt-1 text-[11px] font-body text-bone-muted/80 truncate" title={selectedBarberHoursLabel}>
            Werkdagen: {selectedBarberHoursLabel}
          </p>
        {/if}
      </div>
    </div>

    <!-- Row 2: Frequency selector -->
    <div>
      <span class="mb-1.5 block text-[11px] font-body uppercase tracking-wider text-bone-muted">Herhaling</span>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {#each Object.entries(RECURRING_FREQUENCY_LABELS) as [key, label]}
          {@const freq = key as RecurringFrequency}
          {@const active = recFrequency === freq}
          <button
            type="button"
            onclick={() => { recFrequency = freq; scheduleRecurringPreview(true); }}
            aria-pressed={active}
            class="px-3 py-2 text-left border transition-colors {active
              ? 'bg-gold-500 text-surface border-gold-500'
              : 'bg-surface-base text-bone border-white/10 hover:border-gold-500/40'}"
          >
            <span class="block text-xs font-body font-medium leading-tight">{label}</span>
            <span class="block text-[10px] font-body mt-0.5 {active ? 'text-surface/75' : 'text-bone-muted'}">
              {RECURRING_FREQUENCY_DESCRIPTIONS[freq]}
            </span>
          </button>
        {/each}
      </div>
    </div>

    <!-- Row 3: Start Date & Time Slot -->
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <label class="block min-w-0">
        <span class="mb-1.5 block text-[11px] font-body uppercase tracking-wider text-bone-muted">Startdatum</span>
        <input
          type="date"
          bind:value={recStartDate}
          min={todayKey}
          onchange={handleDateInput}
          required
          class="w-full bg-surface-base border border-white/10 px-3 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500 [color-scheme:dark]"
        />
      </label>

      <label class="block min-w-0">
        <span class="mb-1.5 block text-[11px] font-body uppercase tracking-wider text-bone-muted">Tijdstip</span>
        <select
          bind:value={recTimeSlot}
          onchange={() => scheduleRecurringPreview(true)}
          required
          class="w-full bg-surface-base border border-white/10 px-3 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500 tabular-nums [color-scheme:dark]"
        >
          {#each timeOptions as slot}
            <option value={slot}>{slot}</option>
          {/each}
        </select>
      </label>
    </div>

    <!-- Row 4: Occurrence Count (dedicated full-width row — prevents overflow) -->
    <div>
      <div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">
        <label for="rec-occurrences" class="text-[11px] font-body uppercase tracking-wider text-bone-muted">
          Aantal afspraken (2–26)
        </label>
        {#if calculatedEndDate}
          <span class="text-[11px] font-body text-bone-muted tabular-nums">
            t/m <span class="text-bone">{formatDateDisplay(calculatedEndDate)}</span>
          </span>
        {/if}
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex flex-wrap items-center gap-1.5">
          {#each [4, 6, 8, 12, 16] as presetCount}
            {@const isSelected = Number(recOccurrences) === presetCount}
            <button
              type="button"
              onclick={() => setOccurrenceCount(presetCount)}
              class="px-3 py-2 text-xs font-body border tabular-nums transition-colors {isSelected
                ? 'border-gold-500 bg-gold-500/15 text-gold-400 font-medium'
                : 'border-white/10 bg-surface-base text-bone-muted hover:text-bone hover:border-white/20'}"
            >
              {presetCount}×
            </button>
          {/each}
        </div>

        <div class="inline-flex items-center border border-white/10 bg-surface-base">
          <button
            type="button"
            onclick={() => setOccurrenceCount(validOccurrenceCount - 1)}
            disabled={validOccurrenceCount <= 2}
            aria-label="Eén afspraak minder"
            class="px-2.5 py-2 text-bone-muted hover:text-bone hover:bg-white/5 transition-colors disabled:opacity-30 disabled:pointer-events-none"
          >
            <Minus size={14} />
          </button>
          <input
            id="rec-occurrences"
            type="number"
            min="2"
            max="26"
            bind:value={recOccurrences}
            oninput={handleOccurrenceInput}
            onblur={handleOccurrenceBlur}
            required
            class="w-12 bg-transparent py-2 text-center text-sm font-body text-bone focus:outline-none tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <button
            type="button"
            onclick={() => setOccurrenceCount(validOccurrenceCount + 1)}
            disabled={validOccurrenceCount >= 26}
            aria-label="Eén afspraak meer"
            class="px-2.5 py-2 text-bone-muted hover:text-bone hover:bg-white/5 transition-colors disabled:opacity-30 disabled:pointer-events-none"
          >
            <Plus size={14} />
          </button>
        </div>
      </div>
    </div>

    <!-- Row 5: Optional Note -->
    <label class="block">
      <span class="mb-1.5 block text-[11px] font-body uppercase tracking-wider text-bone-muted">
        Notitie <span class="normal-case tracking-normal text-bone-muted/60">(optioneel, geldt voor deze reeks)</span>
      </span>
      <input
        type="text"
        bind:value={recNotes}
        maxlength="1000"
        placeholder="Bijv. vaste coupe, voorkeur voor zijkanten..."
        class="w-full bg-surface-base border border-white/10 px-3 py-2 text-sm font-body text-bone placeholder:text-bone-muted/40 focus:outline-none focus:border-gold-500"
      />
    </label>

    {#if recError}
      <div class="border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs font-body text-red-300">
        {recError}
      </div>
    {/if}

    <!-- Row 6: Live Availability Preview -->
    <div class="border border-white/10 bg-surface-base p-3.5 space-y-2.5">
      <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-body">
        <span class="text-bone-muted uppercase tracking-wider text-[11px]">Voorbeeld datums</span>
        {#if loadingRecPreview}
          <span class="text-gold-400 animate-pulse text-xs">Beschikbaarheid controleren...</span>
        {:else if recPreview.length > 0}
          <span class="text-bone-muted tabular-nums">
            <span class="text-emerald-400 font-medium">{recAvailableCount} beschikbaar</span>
            {#if recConflictCount > 0}
              <span class="mx-1 text-white/20">·</span>
              <span class="text-amber-300">{recConflictCount} {recConflictCount === 1 ? 'conflict' : 'conflicten'}</span>
            {/if}
          </span>
        {/if}
      </div>

      {#if loadingRecPreview && recPreview.length === 0}
        <div class="space-y-1.5 py-1">
          {#each [1, 2, 3] as _}
            <div class="h-7 bg-white/[0.03] animate-pulse"></div>
          {/each}
        </div>
      {:else if recPreview.length > 0}
        <div class="max-h-52 overflow-y-auto divide-y divide-white/5 pr-1">
          {#each recPreview as occ, index (occ.date)}
            <div class="py-2 flex items-center justify-between gap-3 text-xs font-body">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="text-[11px] text-bone-muted/60 tabular-nums w-5 shrink-0">#{index + 1}</span>
                <span class="text-bone tabular-nums capitalize truncate">
                  {weekdayLabel(occ.date)} {formatDateDisplay(occ.date)} · {occ.timeSlot}
                </span>
              </div>
              {#if occ.available}
                <span class="inline-flex items-center gap-1 px-2 py-0.5 border border-emerald-500/20 bg-emerald-500/10 text-emerald-400 text-[11px] shrink-0">
                  <Check size={12} />
                  Beschikbaar
                </span>
              {:else}
                <span class="inline-flex items-center gap-1 px-2 py-0.5 border border-amber-500/20 bg-amber-500/10 text-amber-300 text-[11px] text-right max-w-[55%]">
                  <AlertTriangle size={12} class="shrink-0" />
                  <span class="truncate">{occ.reason || 'Bezet'}</span>
                </span>
              {/if}
            </div>
          {/each}
        </div>

        {#if !loadingRecPreview && recAvailableCount === 0}
          <div class="border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs font-body text-amber-200 flex items-start gap-2">
            <AlertTriangle size={14} class="shrink-0 mt-0.5 text-amber-300" />
            <span>Geen enkel moment is beschikbaar. Kies een andere startdatum, tijdstip of barber.</span>
          </div>
        {:else if !loadingRecPreview && recConflictCount > 0}
          <div class="border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] font-body text-bone-muted flex items-start gap-2">
            <Info size={13} class="shrink-0 mt-0.5 text-gold-500" />
            <span>
              Conflicterende datums worden automatisch overgeslagen; alleen de {recAvailableCount} beschikbare {recAvailableCount === 1 ? 'afspraak wordt' : 'afspraken worden'} ingepland.
            </span>
          </div>
        {/if}
      {:else if !recError}
        <p class="text-xs font-body text-bone-muted/70 py-2">
          Kies een behandeling, barber, datum en tijdstip om de datums te controleren.
        </p>
      {/if}
    </div>

    <!-- Footer -->
    <div class="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-white/10">
      <div class="text-[11px] font-body text-bone-muted truncate">
        {#if selectedService && selectedBarber}
          <span>{selectedService.name} · {selectedBarber.displayName} · {selectedService.duration} min</span>
        {/if}
      </div>

      <div class="flex items-center justify-end gap-2.5 shrink-0">
        <button
          type="button"
          onclick={onClose}
          class="px-3 py-2 text-xs font-body text-bone-muted hover:text-bone transition-colors"
        >
          Annuleren
        </button>
        <button
          type="submit"
          disabled={submittingRecurring || loadingRecPreview || recAvailableCount === 0 || !isOccurrenceCountValid}
          class="inline-flex items-center gap-2 px-4 py-2 bg-gold-500 text-surface text-xs font-body font-medium hover:bg-gold-600 transition-colors disabled:opacity-40 disabled:pointer-events-none"
        >
          <Repeat size={14} />
          {submittingRecurring
            ? 'Inplannen...'
            : `Plan ${recAvailableCount} ${recAvailableCount === 1 ? 'afspraak' : 'afspraken'} in`}
        </button>
      </div>
    </div>
  {/if}
</form>
