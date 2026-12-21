<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import { AlertTriangle, CalendarOff, Clock3, Eye, EyeOff, Plus, Trash2 } from 'lucide-svelte';
  import { toast } from '$lib/stores/toast';

  let { data } = $props();

  type ClosureConflict = {
    id: number;
    date: string;
    timeSlot: string;
    clientName: string;
    serviceName: string;
    status: string;
  };

  type ShopClosure = {
    id: number;
    startDate: string;
    endDate: string;
    startTime: string | null;
    endTime: string | null;
    reason: string | null;
    showReason: boolean;
  };

  const today = (() => {
    const value = new Date();
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  })();

  const dayNames: Record<number, string> = {
    1: 'Maandag',
    2: 'Dinsdag',
    3: 'Woensdag',
    4: 'Donderdag',
    5: 'Vrijdag',
    6: 'Zaterdag',
    7: 'Zondag'
  };

  let saving = $state<Record<number, boolean>>({});
  let saveStatus = $state<Record<number, 'success' | 'error' | null>>({});

  let days = $state<Array<{
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isActive: boolean;
  }>>([]);

  $effect(() => {
    if (data?.openingHours && data.openingHours.length > 0) {
      const hoursMap = new Map(data.openingHours.map(h => [h.dayOfWeek, h]));

      days = Array.from({ length: 7 }, (_, i) => {
        const dayOfWeek = i + 1;
        const existing = hoursMap.get(dayOfWeek);
        return {
          dayOfWeek,
          openTime: existing?.openTime?.substring(0, 5) ?? '09:00',
          closeTime: existing?.closeTime?.substring(0, 5) ?? '17:00',
          isActive: existing?.isActive ?? true
        };
      });
    } else {
      days = Array.from({ length: 7 }, (_, i) => {
        const dayOfWeek = i + 1;
        const isWeekend = dayOfWeek === 6 || dayOfWeek === 7;
        return {
          dayOfWeek,
          openTime: isWeekend ? '10:00' : '09:00',
          closeTime: isWeekend ? '16:00' : '17:00',
          isActive: dayOfWeek <= 6
        };
      });
    }
  });

  async function saveDay(day: typeof days[0]) {
    const dayNum = day.dayOfWeek;
    saving[dayNum] = true;
    saveStatus[dayNum] = null;

    try {
      const body: Record<string, unknown> = {
        dayOfWeek: day.dayOfWeek,
        isActive: day.isActive
      };

      if (day.isActive) {
        body.openTime = day.openTime;
        body.closeTime = day.closeTime;

        if (!day.openTime || !day.closeTime) {
          toast.error(`${dayNames[day.dayOfWeek]}: Vul beide tijden in`);
          saving[dayNum] = false;
          return;
        }

        if (day.closeTime <= day.openTime) {
          toast.error(`${dayNames[day.dayOfWeek]}: Sluitingstijd moet na openingstijd liggen`);
          saving[dayNum] = false;
          return;
        }
      } else {
        body.openTime = '00:00';
        body.closeTime = '00:00';
      }

      const res = await fetch('/admin/api/opening-hours', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      const result = await res.json();

      if (res.ok) {
        saveStatus[dayNum] = 'success';
        toast.success(`${dayNames[day.dayOfWeek]} opgeslagen`);
        setTimeout(() => { saveStatus[dayNum] = null; }, 2000);
      } else {
        saveStatus[dayNum] = 'error';
        toast.error(result.error || `Fout bij opslaan ${dayNames[day.dayOfWeek]}`);
      }
    } catch {
      saveStatus[dayNum] = 'error';
      toast.error('Netwerkfout. Probeer opnieuw.');
    }

    saving[dayNum] = false;
  }

  function toggleActive(dayOfWeek: number) {
    const day = days.find(d => d.dayOfWeek === dayOfWeek);
    if (day) {
      const nextActive = !day.isActive;
      day.isActive = nextActive;

      if (nextActive && (!day.openTime || !day.closeTime || day.closeTime <= day.openTime)) {
        const isWeekend = day.dayOfWeek === 6 || day.dayOfWeek === 7;
        day.openTime = isWeekend ? '10:00' : '09:00';
        day.closeTime = isWeekend ? '16:00' : '17:00';
      }

      saveDay(day);
    }
  }

  function updateTime(dayOfWeek: number, field: 'openTime' | 'closeTime', value: string) {
    const day = days.find(d => d.dayOfWeek === dayOfWeek);
    if (day) {
      day[field] = value;
    }
  }

  function formatHours(day: typeof days[0]): string {
    if (!day.isActive) return 'Gesloten';
    return `${day.openTime} - ${day.closeTime}`;
  }

  // ── Afwijkende openingstijden ──
  let closures = $derived<ShopClosure[]>(data.closures ?? []);
  let closureMode = $state<'days' | 'hours'>('days');
  let closureStartDate = $state(today);
  let closureEndDate = $state(today);
  let closureStartTime = $state('12:00');
  let closureEndTime = $state('17:00');
  let closureReason = $state('');
  let closureShowReason = $state(false);
  let savingClosure = $state(false);
  let togglingClosureId = $state<number | null>(null);
  let closureConflicts = $state<ClosureConflict[]>([]);
  let closureNeedsConfirmation = $state(false);

  function resetClosureConfirmation() {
    closureConflicts = [];
    closureNeedsConfirmation = false;
  }

  function setClosureMode(next: 'days' | 'hours') {
    if (closureMode === next) return;
    closureMode = next;
    resetClosureConfirmation();
  }

  function formatNlDate(value: string): string {
    return new Date(`${value}T00:00:00`).toLocaleDateString('nl-NL', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  function closurePeriodLabel(c: ShopClosure): string {
    if (c.startTime && c.endTime) {
      return `${formatNlDate(c.startDate)} · ${c.startTime.slice(0, 5)} - ${c.endTime.slice(0, 5)}`;
    }
    return c.startDate === c.endDate
      ? formatNlDate(c.startDate)
      : `${formatNlDate(c.startDate)} – ${formatNlDate(c.endDate)}`;
  }

  function closureStatus(c: ShopClosure): { label: string; cls: string } {
    if (c.endDate < today) {
      return { label: 'Verlopen', cls: 'border-white/10 bg-surface-low text-bone-muted' };
    }
    if (c.startDate <= today && c.endDate >= today) {
      return { label: 'Actief', cls: 'border-red-500/25 bg-red-500/10 text-red-400' };
    }
    return { label: 'Komend', cls: 'border-gold-500/25 bg-gold-500/10 text-gold-500' };
  }

  async function submitClosure(confirmConflicts = false) {
    if (!closureStartDate) return;
    if (closureMode === 'days' && !closureEndDate) return;
    if (closureMode === 'hours') {
      if (!closureStartTime || !closureEndTime) {
        toast.error('Vul zowel een begin- als eindtijd in');
        return;
      }
      if (closureStartTime >= closureEndTime) {
        toast.error('De eindtijd moet na de begintijd liggen');
        return;
      }
    }

    savingClosure = true;
    try {
      const payload = closureMode === 'hours'
        ? {
            startDate: closureStartDate,
            endDate: closureStartDate,
            startTime: closureStartTime,
            endTime: closureEndTime,
            reason: closureReason,
            showReason: closureShowReason,
            confirmConflicts
          }
        : {
            startDate: closureStartDate,
            endDate: closureEndDate,
            startTime: null,
            endTime: null,
            reason: closureReason,
            showReason: closureShowReason,
            confirmConflicts
          };

      const res = await fetch('/admin/api/shop-closures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await res.json();
      if (!res.ok) {
        if (result.requiresConfirmation) {
          closureConflicts = result.conflicts ?? [];
          closureNeedsConfirmation = true;
          return;
        }
        toast.error(result.error || 'Afwijkende openingstijd kon niet worden opgeslagen');
        return;
      }

      toast.success('Afwijkende openingstijd opgeslagen');
      closureReason = '';
      closureShowReason = false;
      resetClosureConfirmation();
      await invalidateAll();
    } catch {
      toast.error('Afwijkende openingstijd kon niet worden opgeslagen');
    } finally {
      savingClosure = false;
    }
  }

  async function toggleClosureShowReason(c: ShopClosure) {
    togglingClosureId = c.id;
    try {
      const nextShowReason = !c.showReason;
      const res = await fetch('/admin/api/shop-closures', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: c.id, showReason: nextShowReason })
      });
      const result = await res.json();
      if (!res.ok) {
        toast.error(result.error || 'Wijzigen mislukt');
        return;
      }
      toast.success(nextShowReason ? 'Reden zichtbaar op website' : 'Reden verborgen op website');
      await invalidateAll();
    } catch {
      toast.error('Wijzigen mislukt');
    } finally {
      togglingClosureId = null;
    }
  }

  async function removeClosure(c: ShopClosure) {
    if (!confirm(`Afwijkende openingstijd (${closurePeriodLabel(c)}) verwijderen?`)) return;
    const res = await fetch('/admin/api/shop-closures', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: c.id })
    });
    const result = await res.json();
    if (!res.ok) {
      toast.error(result.error || 'Verwijderen mislukt');
      return;
    }
    toast.success('Afwijkende openingstijd verwijderd');
    await invalidateAll();
  }
</script>

<svelte:head>
  <title>Openingstijden - Cyrus Beheer</title>
</svelte:head>

<div class="space-y-6">
  <section class="border border-white/5 bg-surface-base p-6 md:p-8">
    <span class="font-body text-label text-gold-500">BESCHIKBAARHEID</span>
    <h1 class="mt-3 font-display text-heading text-bone">Openingstijden</h1>
    <p class="mt-3 max-w-xl font-body text-sm leading-7 text-bone-muted">
      Stel per dag in wanneer klanten afspraken kunnen boeken.
    </p>
  </section>

  <section class="grid gap-4 xl:grid-cols-2">
    {#each days as day}
      <article class="border border-white/5 bg-surface-base p-5 transition-opacity {day.isActive ? '' : 'opacity-70'}">
        <div class="flex items-start justify-between gap-4">
          <div>
            <h2 class="font-display text-subheading text-bone">{dayNames[day.dayOfWeek]}</h2>
            <div class="mt-3 flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center gap-2 border px-2.5 py-1 font-body text-xs {day.isActive ? 'border-gold-500/20 bg-gold-500/10 text-gold-500' : 'border-white/10 bg-surface-low text-bone-muted'}">
                <Clock3 size={13} />
                {day.isActive ? 'Open' : 'Gesloten'}
              </span>
              <span class="font-body text-sm text-bone-muted">{formatHours(day)}</span>
            </div>
          </div>

          <div class="flex items-center gap-3">
            <button
              onclick={() => toggleActive(day.dayOfWeek)}
              class="relative h-6 w-12 rounded-full transition-colors {day.isActive ? 'bg-gold-500' : 'bg-surface-low border border-white/10'}"
              aria-label="{day.isActive ? 'Sluiten' : 'Openen'} {dayNames[day.dayOfWeek]}"
            >
              <span class="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-surface transition-transform {day.isActive ? 'translate-x-6' : 'translate-x-0'}"></span>
            </button>
          </div>
        </div>

        <div class="mt-6 grid grid-cols-[1fr_auto_1fr] items-end gap-3">
          <div>
            <label for="open-{day.dayOfWeek}" class="mb-2 block font-body text-xs text-bone-muted">Opening</label>
            <input
              id="open-{day.dayOfWeek}"
              type="time"
              value={day.openTime}
              oninput={(e) => updateTime(day.dayOfWeek, 'openTime', e.currentTarget.value)}
              onchange={() => saveDay(day)}
              disabled={!day.isActive}
              class="w-full bg-surface-low border border-white/10 px-4 py-3 font-body text-base text-bone transition-colors focus:border-gold-500 focus:outline-none disabled:opacity-40"
            />
          </div>

          <span class="pb-3 font-body text-sm text-bone-muted">tot</span>

          <div>
            <label for="close-{day.dayOfWeek}" class="mb-2 block font-body text-xs text-bone-muted">Sluiting</label>
            <input
              id="close-{day.dayOfWeek}"
              type="time"
              value={day.closeTime}
              oninput={(e) => updateTime(day.dayOfWeek, 'closeTime', e.currentTarget.value)}
              onchange={() => saveDay(day)}
              disabled={!day.isActive}
              class="w-full bg-surface-low border border-white/10 px-4 py-3 font-body text-base text-bone transition-colors focus:border-gold-500 focus:outline-none disabled:opacity-40"
            />
          </div>
        </div>
      </article>
    {/each}
  </section>

  <div class="border border-white/5 bg-surface-low p-4">
    <p class="font-body text-sm text-bone-muted">
      <span class="font-semibold text-gold-500">Opslaan:</span> wijzigingen worden automatisch opgeslagen wanneer je een tijd wijzigt of een dag opent/sluit.
    </p>
  </div>

  <!-- Afwijkende openingstijden -->
  <section class="border border-white/5 bg-surface-base">
    <div class="flex flex-wrap items-center justify-between gap-4 border-b border-white/5 p-5">
      <div class="flex items-center gap-3">
        <CalendarOff size={20} class="text-gold-500" />
        <div>
          <span class="font-body text-label text-gold-500">UITZONDERINGEN</span>
          <h2 class="mt-1 font-display text-subheading text-bone">Afwijkende openingstijden</h2>
          <p class="mt-1 font-body text-xs text-bone-muted">
            Sluit de winkel voor één dag, een periode of specifieke uren. Klanten zien dit bij de openingstijden en kunnen dan niet boeken.
          </p>
        </div>
      </div>

      <div class="inline-flex border border-white/10 bg-surface-low p-0.5">
        <button
          type="button"
          onclick={() => setClosureMode('days')}
          aria-pressed={closureMode === 'days'}
          class="px-3 py-1.5 font-body text-xs transition-colors {closureMode === 'days' ? 'bg-gold-500 text-surface' : 'text-bone-muted hover:text-bone'}"
        >Hele dag(en)</button>
        <button
          type="button"
          onclick={() => setClosureMode('hours')}
          aria-pressed={closureMode === 'hours'}
          class="px-3 py-1.5 font-body text-xs transition-colors {closureMode === 'hours' ? 'bg-gold-500 text-surface' : 'text-bone-muted hover:text-bone'}"
        >Specifieke tijden</button>
      </div>
    </div>

    <form class="grid gap-4 border-b border-white/5 p-5 md:grid-cols-2 xl:grid-cols-4" onsubmit={(event) => { event.preventDefault(); submitClosure(false); }}>
      {#if closureMode === 'days'}
        <label class="block">
          <span class="mb-2 block font-body text-xs text-bone-muted">Van</span>
          <input type="date" bind:value={closureStartDate} oninput={resetClosureConfirmation} min={today} required class="w-full min-w-0 border border-white/10 bg-surface-low px-3 py-2.5 font-body text-sm text-bone focus:border-gold-500 focus:outline-none" />
        </label>
        <label class="block">
          <span class="mb-2 block font-body text-xs text-bone-muted">Tot en met</span>
          <input type="date" bind:value={closureEndDate} oninput={resetClosureConfirmation} min={closureStartDate || today} required class="w-full min-w-0 border border-white/10 bg-surface-low px-3 py-2.5 font-body text-sm text-bone focus:border-gold-500 focus:outline-none" />
        </label>
      {:else}
        <label class="block">
          <span class="mb-2 block font-body text-xs text-bone-muted">Datum</span>
          <input type="date" bind:value={closureStartDate} oninput={resetClosureConfirmation} min={today} required class="w-full min-w-0 border border-white/10 bg-surface-low px-3 py-2.5 font-body text-sm text-bone focus:border-gold-500 focus:outline-none" />
        </label>
        <div class="grid grid-cols-2 gap-3">
          <label class="block">
            <span class="mb-2 block font-body text-xs text-bone-muted">Van tijd</span>
            <input type="time" bind:value={closureStartTime} oninput={resetClosureConfirmation} required class="w-full min-w-0 border border-white/10 bg-surface-low px-3 py-2.5 font-body text-sm text-bone focus:border-gold-500 focus:outline-none" />
          </label>
          <label class="block">
            <span class="mb-2 block font-body text-xs text-bone-muted">Tot tijd</span>
            <input type="time" bind:value={closureEndTime} oninput={resetClosureConfirmation} required class="w-full min-w-0 border border-white/10 bg-surface-low px-3 py-2.5 font-body text-sm text-bone focus:border-gold-500 focus:outline-none" />
          </label>
        </div>
      {/if}

      <div class="md:col-span-2 space-y-2.5">
        <label class="block">
          <span class="mb-2 block font-body text-xs text-bone-muted">Reden <span class="text-bone-muted/60">(optioneel)</span></span>
          <input bind:value={closureReason} maxlength="255" placeholder="Bijv. Kerstvakantie, Koningsdag of verbouwing" class="w-full border border-white/10 bg-surface-low px-3 py-2.5 font-body text-sm text-bone placeholder:text-bone-muted/40 focus:border-gold-500 focus:outline-none" />
        </label>
        <label class="inline-flex items-center gap-2.5 cursor-pointer select-none">
          <input type="checkbox" bind:checked={closureShowReason} class="h-4 w-4 accent-gold-500" />
          <span class="font-body text-xs text-bone-muted">Reden tonen op website bij openingstijden</span>
        </label>
      </div>

      {#if closureNeedsConfirmation}
        <div class="md:col-span-2 xl:col-span-4 border border-amber-400/25 bg-amber-400/10 p-4">
          <div class="flex items-start gap-3">
            <AlertTriangle size={18} class="mt-0.5 shrink-0 text-amber-300" />
            <div class="min-w-0">
              <p class="font-body text-sm text-amber-200">{closureConflicts.length} bestaande {closureConflicts.length === 1 ? 'afspraak' : 'afspraken'} in deze periode</p>
              <p class="mt-1 font-body text-xs text-bone-muted">Bestaande afspraken blijven staan. Controleer ze voordat je de winkel sluit.</p>
              <div class="mt-3 grid gap-2 sm:grid-cols-2">
                {#each closureConflicts as conflict}
                  <div class="border border-white/10 bg-surface-base px-3 py-2 font-body text-xs">
                    <span class="text-gold-500">{formatNlDate(conflict.date)} om {conflict.timeSlot.slice(0, 5)}</span>
                    <span class="mt-1 block truncate text-bone">{conflict.clientName} - {conflict.serviceName}</span>
                  </div>
                {/each}
              </div>
            </div>
          </div>
        </div>
      {/if}

      <div class="flex flex-wrap items-center gap-3 md:col-span-2 xl:col-span-4">
        <button type={closureNeedsConfirmation ? 'button' : 'submit'} onclick={() => closureNeedsConfirmation && submitClosure(true)} disabled={savingClosure} class="inline-flex items-center gap-2 bg-gold-500 px-4 py-2.5 font-body text-sm text-surface transition-colors hover:bg-gold-400 disabled:opacity-50">
          {#if closureNeedsConfirmation}<AlertTriangle size={16} /> Toch sluiten{:else}<Plus size={16} /> Sluiting opslaan{/if}
        </button>
        {#if closureNeedsConfirmation}
          <button type="button" onclick={resetClosureConfirmation} class="px-4 py-2.5 font-body text-sm text-bone-muted hover:text-bone">Annuleren</button>
        {/if}
      </div>
    </form>

    {#if closures.length === 0}
      <div class="p-10 text-center">
        <CalendarOff size={26} class="mx-auto text-bone-muted/40" />
        <p class="mt-3 font-body text-sm text-bone-muted">Geen afwijkende openingstijden ingesteld.</p>
      </div>
    {:else}
      <div class="divide-y divide-white/5">
        {#each closures as closure (closure.id)}
          {@const badge = closureStatus(closure)}
          <div class="flex flex-wrap items-center justify-between gap-4 p-5">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-body text-sm text-bone">{closurePeriodLabel(closure)}</span>
                <span class="border px-2 py-0.5 font-body text-[11px] {badge.cls}">{badge.label}</span>
                {#if closure.startTime && closure.endTime}
                  <span class="border border-white/10 bg-surface-low px-2 py-0.5 font-body text-[11px] text-bone-muted">Gedeeltelijk gesloten</span>
                {/if}
              </div>
              {#if closure.reason}
                <div class="mt-1.5 flex flex-wrap items-center gap-2">
                  <p class="font-body text-xs text-bone-muted">{closure.reason}</p>
                  <button
                    type="button"
                    aria-pressed={closure.showReason}
                    disabled={togglingClosureId === closure.id}
                    onclick={() => toggleClosureShowReason(closure)}
                    class="inline-flex items-center gap-1 border px-2 py-0.5 font-body text-[11px] transition-colors disabled:opacity-50 {closure.showReason ? 'border-gold-500/25 bg-gold-500/10 text-gold-500 hover:bg-gold-500/20' : 'border-white/10 bg-surface-low text-bone-muted hover:border-white/20 hover:text-bone'}"
                  >
                    {#if closure.showReason}
                      <Eye size={12} /> Zichtbaar voor klanten
                    {:else}
                      <EyeOff size={12} /> Alleen intern
                    {/if}
                  </button>
                </div>
              {/if}
            </div>
            <button
              type="button"
              onclick={() => removeClosure(closure)}
              aria-label="Afwijkende openingstijd verwijderen"
              class="inline-flex h-9 w-9 items-center justify-center border border-white/10 text-bone-muted hover:border-red-500/30 hover:text-red-400"
            >
              <Trash2 size={15} />
            </button>
          </div>
        {/each}
      </div>
    {/if}
  </section>
</div>
