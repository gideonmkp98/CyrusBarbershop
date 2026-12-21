<script lang="ts">
  import { untrack } from 'svelte';
  import { toast } from '$lib/stores/toast';
  import {
    CalendarPlus,
    Mail,
    Pencil,
    Phone,
    Repeat,
    Trash2,
    X
  } from 'lucide-svelte';
  import {
    RECURRING_FREQUENCY_LABELS,
    formatSeriesScheduleLabel,
    type RecurringFrequency
  } from '$lib/utils/recurring';
  import RecurringSeriesPlanner, {
    type PlannerOpeningHour,
    type PlannerService,
    type PlannerStaff,
    type PlannerStaffSchedule
  } from './RecurringSeriesPlanner.svelte';

  export type ClientItem = {
    id: number;
    name: string;
    email: string | null;
    phone: string | null;
    normalizedPhone: string | null;
    notes: string | null;
    appointmentCount?: number;
    lastAppointmentDate?: string | null;
  };

  type ClientAppointment = {
    id: number;
    date: string;
    timeSlot: string;
    status: string;
    notes: string | null;
    serviceId?: number;
    serviceName: string;
    duration: number;
    staffId?: number | null;
    barberName: string | null;
    recurringSeriesId?: number | null;
  };

  type RecurringSeriesItem = {
    id: number;
    clientId: number;
    serviceId: number;
    staffId: number;
    frequency: RecurringFrequency;
    timeSlot: string;
    startDate: string;
    occurrences: number;
    notes: string | null;
    isActive: boolean;
    serviceName: string;
    barberName: string;
    upcomingCount: number;
    nextDate: string | null;
  };

  type Props = {
    clientId: number | null;
    initialClient?: ClientItem | null;
    canManageClients: boolean;
    services: PlannerService[];
    staff: PlannerStaff[];
    openingHours: PlannerOpeningHour[];
    staffSchedules: PlannerStaffSchedule[];
    onClose: () => void;
    onScheduleSingle: (clientId: number) => void;
    onClientUpdated: (client: ClientItem) => void;
    onClientDeleted: (clientId: number) => void;
    onAppointmentsChanged: () => void | Promise<void>;
  };

  let {
    clientId,
    initialClient = null,
    canManageClients,
    services,
    staff,
    openingHours,
    staffSchedules,
    onClose,
    onScheduleSingle,
    onClientUpdated,
    onClientDeleted,
    onAppointmentsChanged
  }: Props = $props();

  const todayKey = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const statusLabels: Record<string, string> = {
    confirmed: 'Bevestigd',
    completed: 'Afgerond',
    cancelled: 'Geannuleerd',
    no_show: 'Niet verschenen'
  };

  const statusColors: Record<string, string> = {
    confirmed: 'text-gold-400 border-gold-500/25 bg-gold-500/10',
    completed: 'text-emerald-400 border-emerald-500/25 bg-emerald-500/10',
    cancelled: 'text-red-400 border-red-500/25 bg-red-500/10',
    no_show: 'text-amber-300 border-amber-500/25 bg-amber-500/10'
  };

  const statusLeftBorder: Record<string, string> = {
    confirmed: 'border-l-gold-500',
    completed: 'border-l-emerald-500',
    cancelled: 'border-l-red-500/70',
    no_show: 'border-l-amber-400'
  };

  let loadingDetail = $state(false);
  let detailError = $state('');
  let selectedClient = $state<ClientItem | null>(null);
  let detailAppointments = $state<ClientAppointment[]>([]);
  let detailSeries = $state<RecurringSeriesItem[]>([]);
  let detailStats = $state<{
    totalAppointments: number;
    completedCount: number;
    noShowCount: number;
    lastAppointmentDate: string | null;
  }>({
    totalAppointments: 0,
    completedCount: 0,
    noShowCount: 0,
    lastAppointmentDate: null
  });

  let editingClient = $state(false);
  let editName = $state('');
  let editPhone = $state('');
  let editEmail = $state('');
  let editNotes = $state('');
  let editError = $state('');
  let savingEdit = $state(false);

  let confirmingDelete = $state(false);
  let deleting = $state(false);

  let showRecurringForm = $state(false);
  let confirmingStopSeriesId = $state<number | null>(null);
  let stoppingSeriesId = $state<number | null>(null);
  let historyFilter = $state<'all' | 'upcoming' | 'past'>('all');

  let loadRequestId = 0;

  const isBusy = $derived(savingEdit || deleting || stoppingSeriesId !== null);

  const initials = $derived.by(() => {
    const name = selectedClient?.name?.trim() ?? '';
    if (!name) return 'KL';
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
  });

  const upcomingAppointments = $derived(
    detailAppointments.filter((a) => a.status === 'confirmed' && a.date >= todayKey)
  );
  const pastAppointments = $derived(
    detailAppointments.filter((a) => !(a.status === 'confirmed' && a.date >= todayKey))
  );
  const showHistoryFilterTabs = $derived(
    upcomingAppointments.length > 0 && pastAppointments.length > 0
  );
  const filteredAppointments = $derived.by(() => {
    if (!showHistoryFilterTabs || historyFilter === 'all') return detailAppointments;
    return historyFilter === 'upcoming' ? upcomingAppointments : pastAppointments;
  });

  const activeSeries = $derived(
    detailSeries.filter((s) => s.isActive && s.upcomingCount > 0)
  );

  const defaultServiceId = $derived(detailAppointments[0]?.serviceId ?? null);
  const defaultStaffId = $derived(detailAppointments[0]?.staffId ?? null);

  function formatDate(dateValue: string | null | undefined): string {
    if (!dateValue) return '—';
    const [year, month, day] = dateValue.split('-');
    if (!year || !month || !day) return dateValue;
    return `${day}-${month}-${year}`;
  }

  function resetPanels() {
    editingClient = false;
    confirmingDelete = false;
    showRecurringForm = false;
    confirmingStopSeriesId = null;
    editError = '';
  }

  async function fetchClientData(targetClientId: number, options: { silent?: boolean } = {}) {
    const reqId = ++loadRequestId;
    if (!options.silent) {
      loadingDetail = true;
      detailError = '';
    }

    try {
      const [detailRes, seriesRes] = await Promise.all([
        fetch(`/admin/api/clients?id=${targetClientId}`),
        fetch(`/admin/api/recurring?clientId=${targetClientId}`)
      ]);
      if (reqId !== loadRequestId) return;

      const result = await detailRes.json();
      if (!detailRes.ok) {
        detailError = result.error || 'Klantgegevens konden niet worden geladen.';
        return;
      }

      selectedClient = result.client;
      detailAppointments = result.appointments ?? [];
      detailStats = result.stats ?? {
        totalAppointments: 0,
        completedCount: 0,
        noShowCount: 0,
        lastAppointmentDate: null
      };

      if (seriesRes.ok) {
        const seriesPayload = await seriesRes.json();
        if (reqId === loadRequestId) {
          detailSeries = seriesPayload.series ?? [];
        }
      }
    } catch {
      if (reqId === loadRequestId) {
        detailError = 'Klantgegevens konden niet worden geladen.';
      }
    } finally {
      if (reqId === loadRequestId && !options.silent) {
        loadingDetail = false;
      }
    }
  }

  $effect(() => {
    const id = clientId;
    if (!id) {
      loadRequestId++;
      selectedClient = null;
      detailAppointments = [];
      detailSeries = [];
      detailError = '';
      loadingDetail = false;
      resetPanels();
      return;
    }

    const preview = untrack(() => initialClient);
    untrack(() => {
      resetPanels();
      historyFilter = 'all';
      selectedClient = preview && preview.id === id ? preview : null;
      detailAppointments = [];
      detailSeries = [];
      detailStats = {
        totalAppointments: preview?.appointmentCount ?? 0,
        completedCount: 0,
        noShowCount: 0,
        lastAppointmentDate: preview?.lastAppointmentDate ?? null
      };
      void fetchClientData(id, { silent: false });
    });
  });

  function handleWindowKeydown(event: KeyboardEvent) {
    if (!clientId) return;
    if (event.key === 'Escape' && !isBusy) {
      event.preventDefault();
      onClose();
    }
  }

  function handleBackdropClick(event: MouseEvent) {
    if (event.target === event.currentTarget && !isBusy) {
      onClose();
    }
  }

  function toggleRecurringPlanner() {
    if (!selectedClient) return;
    if (showRecurringForm) {
      showRecurringForm = false;
      return;
    }
    editingClient = false;
    confirmingDelete = false;
    showRecurringForm = true;
  }

  function startEdit() {
    if (!selectedClient || !canManageClients) return;
    editName = selectedClient.name;
    editPhone = selectedClient.phone ?? '';
    editEmail = selectedClient.email ?? '';
    editNotes = selectedClient.notes ?? '';
    editError = '';
    confirmingDelete = false;
    showRecurringForm = false;
    editingClient = true;
  }

  function startConfirmDelete() {
    if (!canManageClients) return;
    showRecurringForm = false;
    editingClient = false;
    confirmingDelete = true;
  }

  async function submitEdit(event: Event) {
    event.preventDefault();
    if (!selectedClient || !canManageClients) return;
    editError = '';
    if (editName.trim().length < 2) {
      editError = 'Naam moet minimaal 2 tekens bevatten.';
      return;
    }

    savingEdit = true;
    try {
      const res = await fetch('/admin/api/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedClient.id,
          name: editName.trim(),
          phone: editPhone.trim() || null,
          email: editEmail.trim() || null,
          notes: editNotes.trim() || null
        })
      });
      const result = await res.json();
      if (!res.ok) {
        editError = result.error || 'Klantgegevens konden niet worden bijgewerkt.';
        return;
      }
      const updated = result.client as ClientItem;
      selectedClient = updated;
      editingClient = false;
      toast.success('Klantgegevens bijgewerkt');
      onClientUpdated(updated);
    } catch {
      editError = 'Er is iets misgegaan bij het opslaan.';
    } finally {
      savingEdit = false;
    }
  }

  async function confirmDeleteClient() {
    if (!selectedClient || !canManageClients) return;
    deleting = true;
    detailError = '';
    const deletedId = selectedClient.id;
    try {
      const res = await fetch('/admin/api/clients', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: deletedId })
      });
      const result = await res.json();
      if (!res.ok) {
        detailError = result.error || 'Klant kon niet worden verwijderd.';
        return;
      }
      toast.success('Klant verwijderd');
      onClientDeleted(deletedId);
    } catch {
      detailError = 'Klant kon niet worden verwijderd.';
    } finally {
      deleting = false;
    }
  }

  async function handleRecurringCreated(result: { createdCount: number; skippedCount: number }) {
    showRecurringForm = false;
    const msg =
      result.skippedCount > 0
        ? `${result.createdCount} afspraken ingepland (${result.skippedCount} overgeslagen wegens conflict)`
        : `${result.createdCount} terugkerende afspraken ingepland`;
    toast.success(msg);
    if (clientId) {
      await fetchClientData(clientId, { silent: true });
    }
    await onAppointmentsChanged();
  }

  async function confirmStopSeries(series: RecurringSeriesItem) {
    if (!clientId) return;
    stoppingSeriesId = series.id;
    try {
      const res = await fetch('/admin/api/recurring', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: series.id })
      });
      const result = await res.json();
      if (!res.ok) {
        toast.error(result.error || 'Reeks kon niet worden stopgezet');
        return;
      }
      confirmingStopSeriesId = null;
      toast.success(`Vaste reeks stopgezet (${result.cancelledCount} geannuleerd)`);
      await fetchClientData(clientId, { silent: true });
      await onAppointmentsChanged();
    } catch {
      toast.error('Reeks kon niet worden stopgezet');
    } finally {
      stoppingSeriesId = null;
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#if clientId}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    onclick={handleBackdropClick}
    role="presentation"
    class="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-5"
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-detail-title"
      class="relative bg-surface-base border border-white/10 border-t-gold-500/40 shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
    >
      <!-- Sticky Header -->
      <div class="shrink-0 flex items-start justify-between gap-4 px-5 py-4 sm:px-7 sm:py-5 border-b border-white/10 bg-surface-base">
        <div class="flex items-center gap-3.5 min-w-0">
          <div class="w-11 h-11 shrink-0 border border-gold-500/35 bg-gold-500/10 flex items-center justify-center font-display text-sm tracking-wider text-gold-400">
            {initials}
          </div>
          <div class="min-w-0">
            <h2 id="client-detail-title" class="font-display text-xl sm:text-2xl text-bone tracking-wide truncate">
              {editingClient ? 'Klant bewerken' : selectedClient?.name ?? 'Klantdetails'}
            </h2>
            {#if selectedClient && !editingClient}
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-body text-bone-muted mt-1">
                {#if selectedClient.phone}
                  <a
                    href={`tel:${selectedClient.phone.replace(/\s+/g, '')}`}
                    class="inline-flex items-center gap-1.5 hover:text-gold-400 transition-colors"
                  >
                    <Phone size={12} class="text-gold-500/80 shrink-0" />
                    <span>{selectedClient.phone}</span>
                  </a>
                {/if}
                {#if selectedClient.email}
                  <a
                    href={`mailto:${selectedClient.email}`}
                    class="inline-flex items-center gap-1.5 hover:text-gold-400 transition-colors break-all"
                  >
                    <Mail size={12} class="text-gold-500/80 shrink-0" />
                    <span>{selectedClient.email}</span>
                  </a>
                {/if}
                {#if !selectedClient.phone && !selectedClient.email}
                  <span class="text-bone-muted/70">Geen contactgegevens bekend</span>
                {/if}
              </div>
            {/if}
          </div>
        </div>

        <button
          type="button"
          onclick={() => !isBusy && onClose()}
          disabled={isBusy}
          aria-label="Sluiten"
          class="w-8 h-8 shrink-0 flex items-center justify-center border border-white/10 bg-surface-low text-bone-muted hover:text-bone hover:border-white/25 transition-colors disabled:opacity-40"
        >
          <X size={16} />
        </button>
      </div>

      <!-- Scrollable Content -->
      <div class="flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6 space-y-6">
        {#if detailError}
          <div class="border border-red-500/25 bg-red-500/10 px-4 py-3 text-xs font-body text-red-300">
            {detailError}
          </div>
        {/if}

        {#if loadingDetail}
          <div class="space-y-4 py-4">
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {#each [1, 2, 3, 4] as _}
                <div class="h-16 bg-surface-low border border-white/5 animate-pulse"></div>
              {/each}
            </div>
            <div class="h-10 bg-surface-low border border-white/5 animate-pulse"></div>
            <div class="h-28 bg-surface-low border border-white/5 animate-pulse"></div>
          </div>
        {:else if editingClient && canManageClients}
          <form onsubmit={submitEdit} class="space-y-4">
            <div>
              <label for="edit-client-name" class="block text-[11px] font-body uppercase tracking-wider text-bone-muted mb-2">
                Naam *
              </label>
              <input
                id="edit-client-name"
                type="text"
                bind:value={editName}
                required
                class="w-full bg-surface-low border border-white/10 px-3 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500"
              />
            </div>

            <div class="grid sm:grid-cols-2 gap-4">
              <div>
                <label for="edit-client-phone" class="block text-[11px] font-body uppercase tracking-wider text-bone-muted mb-2">
                  Telefoonnummer
                </label>
                <input
                  id="edit-client-phone"
                  type="tel"
                  bind:value={editPhone}
                  pattern="[0-9\s\-+()]{6,20}"
                  title="Voer een geldig telefoonnummer in (bijv. 06 12345678)"
                  class="w-full bg-surface-low border border-white/10 px-3 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500"
                />
              </div>

              <div>
                <label for="edit-client-email" class="block text-[11px] font-body uppercase tracking-wider text-bone-muted mb-2">
                  E-mailadres
                </label>
                <input
                  id="edit-client-email"
                  type="email"
                  bind:value={editEmail}
                  class="w-full bg-surface-low border border-white/10 px-3 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500"
                />
              </div>
            </div>

            <div>
              <label for="edit-client-notes" class="block text-[11px] font-body uppercase tracking-wider text-bone-muted mb-2">
                Vaste klantnotities
              </label>
              <textarea
                id="edit-client-notes"
                bind:value={editNotes}
                rows="3"
                class="w-full bg-surface-low border border-white/10 px-3 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500 resize-none"
              ></textarea>
            </div>

            {#if editError}
              <div class="border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs font-body text-red-300">
                {editError}
              </div>
            {/if}

            <div class="flex justify-end gap-3 pt-4 border-t border-white/10">
              <button
                type="button"
                onclick={() => (editingClient = false)}
                disabled={savingEdit}
                class="px-4 py-2 text-sm font-body text-bone-muted hover:text-bone transition-colors"
              >
                Annuleren
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                class="px-5 py-2 bg-gold-500 text-surface text-sm font-body font-medium hover:bg-gold-600 transition-colors disabled:opacity-50"
              >
                {savingEdit ? 'Opslaan...' : 'Wijzigingen opslaan'}
              </button>
            </div>
          </form>
        {:else if selectedClient}
          <!-- Fixed Client Notes -->
          {#if selectedClient.notes}
            <div class="bg-surface-low border border-white/10 border-l-2 border-l-gold-500 p-4">
              <span class="block text-[10px] font-body uppercase tracking-[0.18em] text-gold-500 mb-1">
                Vaste notities
              </span>
              <p class="text-sm font-body text-bone whitespace-pre-wrap leading-relaxed">{selectedClient.notes}</p>
            </div>
          {/if}

          <!-- 4-Column Summary Strip -->
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div class="bg-surface-low border border-white/5 px-3.5 py-3">
              <span class="block text-[10px] font-body uppercase tracking-wider text-bone-muted">Totaal</span>
              <span class="mt-1 block font-display text-xl text-bone tabular-nums">{detailStats.totalAppointments}</span>
            </div>
            <div class="bg-surface-low border border-white/5 px-3.5 py-3">
              <span class="block text-[10px] font-body uppercase tracking-wider text-bone-muted">Komend</span>
              <span class="mt-1 block font-display text-xl text-gold-400 tabular-nums">{upcomingAppointments.length}</span>
            </div>
            <div class="bg-surface-low border border-white/5 px-3.5 py-3">
              <span class="block text-[10px] font-body uppercase tracking-wider text-bone-muted">Afgerond</span>
              <span class="mt-1 block font-display text-xl text-emerald-400 tabular-nums">{detailStats.completedCount}</span>
            </div>
            <div class="bg-surface-low border border-white/5 px-3.5 py-3">
              <span class="block text-[10px] font-body uppercase tracking-wider text-bone-muted">No-shows</span>
              <span class="mt-1 block font-display text-xl tabular-nums {detailStats.noShowCount > 0 ? 'text-amber-300' : 'text-bone-muted'}">
                {detailStats.noShowCount}
              </span>
            </div>
          </div>

          <!-- Unified Non-Wrapping Action Bar -->
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div class="grid grid-cols-2 sm:flex sm:items-center gap-2">
              <button
                type="button"
                onclick={() => onScheduleSingle(selectedClient!.id)}
                class="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-gold-500 text-surface text-xs sm:text-sm font-body font-medium hover:bg-gold-600 transition-colors whitespace-nowrap"
              >
                <CalendarPlus size={15} />
                <span>Afspraak inplannen</span>
              </button>

              <button
                type="button"
                onclick={toggleRecurringPlanner}
                aria-pressed={showRecurringForm}
                class="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 border text-xs sm:text-sm font-body transition-colors whitespace-nowrap {showRecurringForm
                  ? 'border-gold-500 bg-gold-500/20 text-gold-300'
                  : 'border-gold-500/35 bg-gold-500/10 text-gold-400 hover:bg-gold-500 hover:text-surface'}"
              >
                <Repeat size={15} />
                <span>Terugkerend plannen</span>
              </button>
            </div>

            {#if canManageClients}
              <div class="grid grid-cols-2 sm:flex sm:items-center gap-2">
                <button
                  type="button"
                  onclick={startEdit}
                  class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 border border-white/15 bg-surface-low text-bone text-xs sm:text-sm font-body hover:border-gold-500/50 hover:text-gold-400 transition-colors whitespace-nowrap"
                >
                  <Pencil size={14} />
                  <span>Bewerken</span>
                </button>

                {#if !confirmingDelete}
                  <button
                    type="button"
                    onclick={startConfirmDelete}
                    class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 border border-red-500/30 bg-red-500/10 text-red-400 text-xs sm:text-sm font-body hover:bg-red-500/20 transition-colors whitespace-nowrap"
                  >
                    <Trash2 size={14} />
                    <span>Verwijderen</span>
                  </button>
                {/if}
              </div>
            {/if}
          </div>

          <!-- Embedded Recurring Series Planner -->
          {#if showRecurringForm}
            <RecurringSeriesPlanner
              clientId={selectedClient.id}
              {services}
              {staff}
              {openingHours}
              {staffSchedules}
              {defaultServiceId}
              {defaultStaffId}
              onClose={() => (showRecurringForm = false)}
              onCreated={handleRecurringCreated}
            />
          {/if}

          <!-- Inline Delete Client Confirmation -->
          {#if confirmingDelete && canManageClients}
            <div class="border border-red-500/30 bg-red-500/10 p-4 space-y-3">
              <p class="text-xs font-body text-red-200 leading-relaxed">
                Weet je zeker dat je <strong class="text-bone">{selectedClient.name}</strong> wilt verwijderen? Bestaande afspraken blijven bewaard met hun historische gegevens.
              </p>
              <div class="flex justify-end gap-2">
                <button
                  type="button"
                  onclick={() => (confirmingDelete = false)}
                  disabled={deleting}
                  class="px-3 py-1.5 text-xs font-body text-bone-muted hover:text-bone transition-colors"
                >
                  Annuleren
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onclick={confirmDeleteClient}
                  class="px-3.5 py-1.5 bg-red-500 text-white text-xs font-body hover:bg-red-600 transition-colors disabled:opacity-50"
                >
                  {deleting ? 'Verwijderen...' : 'Definitief verwijderen'}
                </button>
              </div>
            </div>
          {/if}

          <!-- Active Recurring Series -->
          {#if activeSeries.length > 0}
            <div>
              <div class="flex items-center justify-between gap-2 mb-3">
                <h3 class="font-display text-xs uppercase tracking-[0.18em] text-bone-muted">
                  Actieve vaste reeksen
                </h3>
                <span class="px-2 py-0.5 border border-gold-500/25 bg-gold-500/10 text-[11px] font-body text-gold-400 tabular-nums">
                  {activeSeries.length}
                </span>
              </div>

              <div class="space-y-2.5">
                {#each activeSeries as series (series.id)}
                  <div class="bg-surface-low border border-gold-500/20 p-3.5 space-y-2.5">
                    <div class="flex flex-wrap items-start justify-between gap-3">
                      <div class="min-w-0 space-y-1">
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="inline-flex items-center gap-1 px-2 py-0.5 border border-gold-500/25 bg-gold-500/10 text-[11px] font-body text-gold-400">
                            <Repeat size={11} />
                            {RECURRING_FREQUENCY_LABELS[series.frequency]}
                          </span>
                          <span class="text-xs font-body text-bone font-medium">
                            {formatSeriesScheduleLabel(series.frequency, series.startDate, series.timeSlot)}
                          </span>
                          <span class="border border-white/10 bg-surface-base px-2 py-0.5 text-[11px] font-body text-bone-muted tabular-nums">
                            {series.upcomingCount} komend
                          </span>
                        </div>
                        <p class="text-xs font-body text-bone-muted">
                          {series.serviceName} · {series.barberName}
                          {#if series.nextDate}
                            <span class="text-bone-muted/60"> · Volgende: </span>
                            <span class="text-bone tabular-nums">{formatDate(series.nextDate)}</span>
                          {/if}
                        </p>
                        {#if series.notes}
                          <p class="text-[11px] font-body text-bone-muted/80 italic">{series.notes}</p>
                        {/if}
                      </div>

                      {#if confirmingStopSeriesId !== series.id}
                        <button
                          type="button"
                          onclick={() => (confirmingStopSeriesId = series.id)}
                          disabled={stoppingSeriesId !== null}
                          class="px-3 py-1.5 border border-red-500/30 bg-red-500/10 text-red-400 text-xs font-body hover:bg-red-500/20 transition-colors shrink-0 disabled:opacity-40"
                        >
                          Stopzetten
                        </button>
                      {/if}
                    </div>

                    {#if confirmingStopSeriesId === series.id}
                      <div class="border-t border-red-500/20 pt-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-red-500/5 -mx-3.5 -mb-3.5 px-3.5 py-2.5">
                        <p class="text-xs font-body text-red-200">
                          {series.upcomingCount} toekomstige {series.upcomingCount === 1 ? 'afspraak wordt' : 'afspraken worden'} geannuleerd.
                        </p>
                        <div class="flex items-center justify-end gap-2 shrink-0">
                          <button
                            type="button"
                            onclick={() => (confirmingStopSeriesId = null)}
                            disabled={stoppingSeriesId === series.id}
                            class="px-2.5 py-1 text-xs font-body text-bone-muted hover:text-bone transition-colors"
                          >
                            Annuleren
                          </button>
                          <button
                            type="button"
                            disabled={stoppingSeriesId === series.id}
                            onclick={() => confirmStopSeries(series)}
                            class="px-3 py-1 bg-red-500 text-white text-xs font-body hover:bg-red-600 transition-colors disabled:opacity-50"
                          >
                            {stoppingSeriesId === series.id ? 'Stopzetten...' : 'Ja, stopzetten'}
                          </button>
                        </div>
                      </div>
                    {/if}
                  </div>
                {/each}
              </div>
            </div>
          {/if}

          <!-- Appointment History -->
          <div>
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div class="flex items-center gap-2">
                <h3 class="font-display text-xs uppercase tracking-[0.18em] text-bone-muted">
                  Afspraakgeschiedenis
                </h3>
                <span class="px-2 py-0.5 border border-white/10 bg-surface-low text-[11px] font-body text-bone-muted tabular-nums">
                  {detailAppointments.length}
                </span>
              </div>

              {#if showHistoryFilterTabs}
                <div class="inline-flex border border-white/10 bg-surface-low p-0.5 text-[11px] font-body">
                  <button
                    type="button"
                    onclick={() => (historyFilter = 'all')}
                    class="px-2.5 py-1 transition-colors {historyFilter === 'all' ? 'bg-gold-500 text-surface font-medium' : 'text-bone-muted hover:text-bone'}"
                  >
                    Alles
                  </button>
                  <button
                    type="button"
                    onclick={() => (historyFilter = 'upcoming')}
                    class="px-2.5 py-1 transition-colors {historyFilter === 'upcoming' ? 'bg-gold-500 text-surface font-medium' : 'text-bone-muted hover:text-bone'}"
                  >
                    Komend ({upcomingAppointments.length})
                  </button>
                  <button
                    type="button"
                    onclick={() => (historyFilter = 'past')}
                    class="px-2.5 py-1 transition-colors {historyFilter === 'past' ? 'bg-gold-500 text-surface font-medium' : 'text-bone-muted hover:text-bone'}"
                  >
                    Historie ({pastAppointments.length})
                  </button>
                </div>
              {/if}
            </div>

            {#if detailAppointments.length === 0}
              <p class="text-sm font-body text-bone-muted border border-dashed border-white/10 p-6 text-center">
                Nog geen afspraken gevonden voor deze klant.
              </p>
            {:else}
              <div class="space-y-2">
                {#each filteredAppointments as appt (appt.id)}
                  <div
                    class="bg-surface-low border border-white/5 border-l-2 {statusLeftBorder[appt.status] || 'border-l-white/20'} p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  >
                    <div class="min-w-0 space-y-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="font-display text-sm text-gold-400 tabular-nums">
                          {formatDate(appt.date)} · {appt.timeSlot.slice(0, 5)}
                        </span>
                        <span class="text-[11px] font-body text-bone-muted/70 tabular-nums">
                          · {appt.duration} min
                        </span>
                        {#if appt.recurringSeriesId}
                          <span class="inline-flex items-center gap-1 px-1.5 py-0.5 border border-gold-500/20 bg-gold-500/10 text-[10px] font-body text-gold-400">
                            <Repeat size={10} />
                            Vaste reeks
                          </span>
                        {/if}
                      </div>
                      <p class="text-sm font-body text-bone truncate">{appt.serviceName}</p>
                      {#if appt.barberName}
                        <p class="text-xs font-body text-bone-muted">Barber: {appt.barberName}</p>
                      {/if}
                      {#if appt.notes}
                        <p class="text-xs font-body text-bone-muted/80 mt-0.5">{appt.notes}</p>
                      {/if}
                    </div>
                    <span
                      class="self-start sm:self-center px-2.5 py-1 text-xs font-body border shrink-0 {statusColors[appt.status] || 'text-bone-muted border-white/10 bg-surface-base'}"
                    >
                      {statusLabels[appt.status] || appt.status}
                    </span>
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {/if}
      </div>
    </div>
  </div>
{/if}
