<script lang="ts">
  import { onMount } from 'svelte';
  import { browser } from '$app/environment';
  import { goto, replaceState } from '$app/navigation';
  import { toast } from '$lib/stores/toast';
  import {
    CLIENTS_PAGE_SIZE_OPTIONS,
    DEFAULT_CLIENTS_PAGE_SIZE,
    getPageRange,
    getPaginationItems
  } from '$lib/utils/pagination';
  import {
    CalendarPlus,
    ChevronLeft,
    ChevronRight,
    Mail,
    Phone,
    Plus,
    Search,
    UserRound,
    X
  } from 'lucide-svelte';
  import ClientDetailModal, { type ClientItem } from '$lib/components/admin/ClientDetailModal.svelte';

  let { data } = $props();

  let clientsList = $state<ClientItem[]>([]);
  let totalClients = $state(0);
  let currentPage = $state(1);
  let pageSize = $state<number>(DEFAULT_CLIENTS_PAGE_SIZE);
  let initialized = $state(false);

  // Search & pagination state
  let searchQuery = $state('');
  let loadingList = $state(false);
  let searchTimeout: ReturnType<typeof setTimeout> | null = null;
  let listRequestId = 0;
  let listTopRef = $state<HTMLDivElement | null>(null);

  $effect(() => {
    if (!initialized) {
      clientsList = data.clients ?? [];
      totalClients = data.total ?? 0;
      currentPage = data.page ?? 1;
      pageSize = data.pageSize ?? DEFAULT_CLIENTS_PAGE_SIZE;
      searchQuery = data.query ?? '';
      initialized = true;
    }
  });

  const canManageClients = $derived(Boolean(data.canManageClients));
  const pageRange = $derived(getPageRange(currentPage, pageSize, totalClients));
  const totalPages = $derived(pageRange.totalPages);
  const pageItems = $derived(getPaginationItems(currentPage, totalPages));

  // Create modal state
  let showCreateModal = $state(false);
  let createName = $state('');
  let createPhone = $state('');
  let createEmail = $state('');
  let createNotes = $state('');
  let createError = $state('');
  let creating = $state(false);

  // Detail modal state
  let activeClientId = $state<number | null>(null);
  let activeInitialClient = $state<ClientItem | null>(null);

  function formatDate(dateValue: string | null | undefined): string {
    if (!dateValue) return '—';
    const [year, month, day] = dateValue.split('-');
    if (!year || !month || !day) return dateValue;
    return `${day}-${month}-${year}`;
  }

  function syncUrlParams(query: string, page: number, limit: number) {
    if (!browser) return;
    const nextUrl = new URL(window.location.href);
    const trimmed = query.trim();
    if (trimmed) nextUrl.searchParams.set('q', trimmed);
    else nextUrl.searchParams.delete('q');

    if (page > 1) nextUrl.searchParams.set('page', String(page));
    else nextUrl.searchParams.delete('page');

    if (limit !== DEFAULT_CLIENTS_PAGE_SIZE) nextUrl.searchParams.set('limit', String(limit));
    else nextUrl.searchParams.delete('limit');

    replaceState(nextUrl.pathname + nextUrl.search, {});
  }

  async function fetchClients(
    options: {
      query?: string;
      page?: number;
      limit?: number;
      scrollToTop?: boolean;
      allowClampRetry?: boolean;
    } = {}
  ) {
    const targetQuery = options.query ?? searchQuery;
    const targetPage = Math.max(1, options.page ?? currentPage);
    const targetLimit = options.limit ?? pageSize;
    const reqId = ++listRequestId;
    loadingList = true;

    try {
      const offset = (targetPage - 1) * targetLimit;
      const params = new URLSearchParams({
        limit: String(targetLimit),
        offset: String(offset)
      });
      if (targetQuery.trim()) params.set('q', targetQuery.trim());

      const res = await fetch(`/admin/api/clients?${params.toString()}`);
      if (reqId !== listRequestId) return;
      if (!res.ok) {
        toast.error('Klanten konden niet worden geladen');
        return;
      }

      const result = await res.json();
      const nextClients: ClientItem[] = result.clients ?? [];
      const nextTotal: number = result.total ?? nextClients.length;

      if (targetPage > 1 && nextClients.length === 0 && nextTotal > 0 && options.allowClampRetry !== false) {
        const lastPage = Math.max(1, Math.ceil(nextTotal / targetLimit));
        await fetchClients({
          query: targetQuery,
          page: lastPage,
          limit: targetLimit,
          scrollToTop: options.scrollToTop,
          allowClampRetry: false
        });
        return;
      }

      clientsList = nextClients;
      totalClients = nextTotal;
      currentPage = targetPage;
      pageSize = targetLimit;
      syncUrlParams(targetQuery, targetPage, targetLimit);

      if (options.scrollToTop) {
        listTopRef?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch {
      if (reqId === listRequestId) {
        toast.error('Klanten konden niet worden geladen');
      }
    } finally {
      if (reqId === listRequestId) loadingList = false;
    }
  }

  function handleSearchInput() {
    if (searchTimeout) clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      void fetchClients({ query: searchQuery, page: 1, limit: pageSize });
    }, 200);
  }

  function clearSearch() {
    if (searchTimeout) clearTimeout(searchTimeout);
    searchQuery = '';
    void fetchClients({ query: '', page: 1, limit: pageSize });
  }

  function goToPage(targetPage: number) {
    if (loadingList) return;
    const clamped = Math.min(Math.max(1, targetPage), totalPages);
    if (clamped === currentPage) return;
    void fetchClients({ query: searchQuery, page: clamped, limit: pageSize, scrollToTop: true });
  }

  function handlePageSizeChange(event: Event) {
    const select = event.currentTarget as HTMLSelectElement;
    const nextSize = Number.parseInt(select.value, 10);
    if (!Number.isFinite(nextSize) || nextSize === pageSize) return;
    void fetchClients({ query: searchQuery, page: 1, limit: nextSize, scrollToTop: false });
  }

  function openCreateModal() {
    createName = '';
    createPhone = '';
    createEmail = '';
    createNotes = '';
    createError = '';
    creating = false;
    showCreateModal = true;
  }

  function closeCreateModal() {
    showCreateModal = false;
  }

  async function submitCreateClient(event: Event) {
    event.preventDefault();
    createError = '';
    if (createName.trim().length < 2) {
      createError = 'Naam moet minimaal 2 tekens bevatten.';
      return;
    }

    creating = true;
    try {
      const res = await fetch('/admin/api/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: createName.trim(),
          phone: createPhone.trim() || null,
          email: createEmail.trim() || null,
          notes: createNotes.trim() || null
        })
      });
      const result = await res.json();
      if (!res.ok) {
        createError = result.error || 'Klant kon niet worden opgeslagen.';
        return;
      }
      toast.success('Klant opgeslagen');
      showCreateModal = false;
      await fetchClients({ query: searchQuery, page: 1, limit: pageSize });
    } catch {
      createError = 'Er is iets misgegaan bij het opslaan.';
    } finally {
      creating = false;
    }
  }

  function openClientDetail(clientId: number) {
    activeInitialClient = clientsList.find((c) => c.id === clientId) ?? null;
    activeClientId = clientId;
  }

  function closeDetailModal() {
    activeClientId = null;
    activeInitialClient = null;
  }

  function handleClientUpdated(updated: ClientItem) {
    activeInitialClient = updated;
    clientsList = clientsList.map((c) => (c.id === updated.id ? { ...c, ...updated } : c));
  }

  async function handleClientDeleted() {
    const nextTotal = Math.max(0, totalClients - 1);
    const nextMaxPage = Math.max(1, Math.ceil(nextTotal / pageSize));
    const targetPage = Math.min(currentPage, nextMaxPage);
    closeDetailModal();
    await fetchClients({ query: searchQuery, page: targetPage, limit: pageSize });
  }

  async function handleAppointmentsChanged() {
    await fetchClients({ query: searchQuery, page: currentPage, limit: pageSize });
  }

  function scheduleForClient(clientId: number) {
    goto(`/admin/appointments?clientId=${clientId}`);
  }

  function handleCreateModalKeydown(event: KeyboardEvent) {
    if (showCreateModal && event.key === 'Escape' && !creating) {
      event.preventDefault();
      closeCreateModal();
    }
  }

  onMount(() => {
    if (data.initialClientId) {
      openClientDetail(data.initialClientId);
    }
    return () => {
      if (searchTimeout) clearTimeout(searchTimeout);
    };
  });
</script>

<svelte:window onkeydown={handleCreateModalKeydown} />

<svelte:head>
  <title>Klanten — Cyrus Beheer</title>
</svelte:head>

<!-- Header -->
<div class="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
  <div>
    <h1 class="font-display text-heading text-bone">Klanten</h1>
    <p class="text-bone-muted font-body text-sm mt-1">
      {totalClients} {totalClients === 1 ? 'klant' : 'klanten'} {searchQuery.trim() ? 'gevonden' : 'in bestand'}
    </p>
  </div>

  <button
    type="button"
    onclick={openCreateModal}
    class="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gold-500 text-surface text-sm font-body hover:bg-gold-600 transition-colors"
  >
    <Plus size={16} />
    Nieuwe Klant
  </button>
</div>

<!-- Search bar -->
<div bind:this={listTopRef} class="bg-surface-base border border-white/5 p-4 mb-6">
  <div class="relative">
    <Search size={16} class="absolute left-3 top-1/2 -translate-y-1/2 text-bone-muted pointer-events-none" />
    <input
      type="text"
      bind:value={searchQuery}
      oninput={handleSearchInput}
      placeholder="Zoek op naam, e-mail of telefoonnummer..."
      class="w-full bg-surface-low border border-white/10 pl-10 pr-24 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500 placeholder:text-bone-muted/50"
    />
    {#if loadingList}
      <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-body text-bone-muted animate-pulse">Laden...</span>
    {:else if searchQuery.trim()}
      <button
        type="button"
        onclick={clearSearch}
        aria-label="Zoekopdracht wissen"
        class="absolute right-3 top-1/2 -translate-y-1/2 text-bone-muted hover:text-bone transition-colors"
      >
        <X size={16} />
      </button>
    {/if}
  </div>
</div>

<!-- Client list -->
{#if clientsList.length === 0}
  <div class="bg-surface-base border border-white/5 p-16 text-center">
    <div class="w-14 h-14 mx-auto mb-4 rounded-full bg-surface-low flex items-center justify-center">
      <UserRound size={24} class="text-bone-muted/40" />
    </div>
    <p class="text-bone-muted font-body">
      {searchQuery.trim() ? 'Geen klanten gevonden voor deze zoekopdracht' : 'Nog geen klanten opgeslagen'}
    </p>
    <p class="text-bone-muted/60 text-sm font-body mt-1">
      {searchQuery.trim()
        ? 'Probeer een andere naam, e-mailadres of telefoonnummer'
        : 'Klanten worden automatisch toegevoegd bij nieuwe afspraken of handmatig via "+ Nieuwe Klant"'}
    </p>
  </div>
{:else}
  <!-- Mobile cards -->
  <div class="grid gap-3 md:hidden transition-opacity {loadingList ? 'opacity-60' : ''}">
    {#each clientsList as client (client.id)}
      <div class="bg-surface-base border border-white/5 p-4 space-y-3">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 class="font-display text-base text-bone truncate">{client.name}</h2>
            {#if client.phone}
              <p class="mt-1 flex items-center gap-1.5 text-xs font-body text-bone-muted">
                <Phone size={12} class="shrink-0" />
                <span>{client.phone}</span>
              </p>
            {/if}
            {#if client.email}
              <p class="mt-1 flex items-center gap-1.5 text-xs font-body text-bone-muted break-all">
                <Mail size={12} class="shrink-0" />
                <span>{client.email}</span>
              </p>
            {/if}
          </div>
          <span class="px-2 py-0.5 bg-surface-low border border-white/10 text-xs font-body text-bone-muted shrink-0 tabular-nums">
            {client.appointmentCount ?? 0} afspr.
          </span>
        </div>

        {#if client.notes}
          <p class="text-xs font-body text-bone-muted/80 bg-surface-low border border-white/5 px-3 py-2 line-clamp-2">
            {client.notes}
          </p>
        {/if}

        <div class="flex items-center justify-between gap-2 pt-2 border-t border-white/5">
          <span class="text-[11px] font-body text-bone-muted">
            Laatste bezoek: {formatDate(client.lastAppointmentDate)}
          </span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              onclick={() => openClientDetail(client.id)}
              class="px-3 py-1.5 border border-white/10 bg-surface-low text-xs font-body text-bone hover:border-gold-500/40 transition-colors"
            >
              Details
            </button>
            <button
              type="button"
              onclick={() => scheduleForClient(client.id)}
              class="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gold-500 text-surface text-xs font-body hover:bg-gold-600 transition-colors"
            >
              <CalendarPlus size={13} />
              Inplannen
            </button>
          </div>
        </div>
      </div>
    {/each}
  </div>

  <!-- Desktop table -->
  <div class="hidden md:block bg-surface-base border border-white/5 overflow-x-auto transition-opacity {loadingList ? 'opacity-60' : ''}">
    <table class="w-full text-left border-collapse">
      <thead>
        <tr class="border-b border-white/10 text-[11px] font-body uppercase tracking-wider text-bone-muted">
          <th class="px-4 py-3 font-medium">Klant</th>
          <th class="px-4 py-3 font-medium">Telefoon</th>
          <th class="px-4 py-3 font-medium">E-mail</th>
          <th class="px-4 py-3 font-medium">Notities</th>
          <th class="px-4 py-3 font-medium text-right">Afspraken</th>
          <th class="px-4 py-3 font-medium">Laatste bezoek</th>
          <th class="px-4 py-3 font-medium text-right">Acties</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-white/5 text-sm font-body">
        {#each clientsList as client (client.id)}
          <tr class="hover:bg-white/[0.02] transition-colors">
            <td class="px-4 py-3.5 text-bone font-medium whitespace-nowrap">{client.name}</td>
            <td class="px-4 py-3.5 text-bone-muted whitespace-nowrap">{client.phone || '—'}</td>
            <td class="px-4 py-3.5 text-bone-muted max-w-[220px] truncate">{client.email || '—'}</td>
            <td class="px-4 py-3.5 text-bone-muted/80 max-w-[220px] truncate">{client.notes || '—'}</td>
            <td class="px-4 py-3.5 text-bone text-right tabular-nums">{client.appointmentCount ?? 0}</td>
            <td class="px-4 py-3.5 text-bone-muted whitespace-nowrap">{formatDate(client.lastAppointmentDate)}</td>
            <td class="px-4 py-3.5 text-right whitespace-nowrap">
              <div class="inline-flex items-center gap-2">
                <button
                  type="button"
                  onclick={() => openClientDetail(client.id)}
                  class="px-3 py-1.5 border border-white/10 bg-surface-low text-xs font-body text-bone hover:border-gold-500/40 transition-colors"
                >
                  Details
                </button>
                <button
                  type="button"
                  onclick={() => scheduleForClient(client.id)}
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gold-500 text-surface text-xs font-body hover:bg-gold-600 transition-colors"
                >
                  <CalendarPlus size={13} />
                  Afspraak inplannen
                </button>
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <!-- Pagination bar -->
  <div class="bg-surface-base border border-white/5 px-4 py-3 mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
    <div class="flex flex-wrap items-center gap-3 text-xs font-body text-bone-muted">
      <span class="tabular-nums">
        Toont {pageRange.start}–{pageRange.end} van {totalClients} {totalClients === 1 ? 'klant' : 'klanten'}
      </span>
      <label class="inline-flex items-center gap-2">
        <span>Per pagina</span>
        <select
          value={pageSize}
          onchange={handlePageSizeChange}
          disabled={loadingList}
          aria-label="Aantal klanten per pagina"
          class="bg-surface-low border border-white/10 px-2 py-1 text-xs font-body text-bone focus:outline-none focus:border-gold-500 disabled:opacity-50"
        >
          {#each CLIENTS_PAGE_SIZE_OPTIONS as option}
            <option value={option}>{option}</option>
          {/each}
        </select>
      </label>
    </div>

    {#if totalPages > 1}
      <nav aria-label="Paginering" class="flex items-center justify-between sm:justify-end gap-1.5">
        <button
          type="button"
          onclick={() => goToPage(currentPage - 1)}
          disabled={currentPage <= 1 || loadingList}
          class="inline-flex items-center gap-1 px-2.5 py-1.5 border border-white/10 bg-surface-low text-xs font-body text-bone hover:border-gold-500/40 transition-colors disabled:opacity-40 disabled:pointer-events-none"
        >
          <ChevronLeft size={14} />
          <span>Vorige</span>
        </button>

        <div class="hidden sm:inline-flex items-center gap-1">
          {#each pageItems as item}
            {#if item === 'ellipsis'}
              <span class="px-2 py-1 text-xs font-body text-bone-muted">…</span>
            {:else}
              <button
                type="button"
                onclick={() => goToPage(item)}
                disabled={loadingList}
                aria-current={item === currentPage ? 'page' : undefined}
                class="min-w-[30px] px-2 py-1.5 border text-xs font-body tabular-nums transition-colors disabled:opacity-50 {item === currentPage ? 'bg-gold-500 text-surface border-gold-500 font-medium' : 'bg-surface-low text-bone border-white/10 hover:border-gold-500/40'}"
              >
                {item}
              </button>
            {/if}
          {/each}
        </div>

        <span class="sm:hidden text-xs font-body text-bone-muted tabular-nums">
          Pagina {currentPage} / {totalPages}
        </span>

        <button
          type="button"
          onclick={() => goToPage(currentPage + 1)}
          disabled={currentPage >= totalPages || loadingList}
          class="inline-flex items-center gap-1 px-2.5 py-1.5 border border-white/10 bg-surface-low text-xs font-body text-bone hover:border-gold-500/40 transition-colors disabled:opacity-40 disabled:pointer-events-none"
        >
          <span>Volgende</span>
          <ChevronRight size={14} />
        </button>
      </nav>
    {/if}
  </div>
{/if}

<!-- Create Client Modal -->
{#if showCreateModal}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    onclick={(e) => { if (e.target === e.currentTarget && !creating) closeCreateModal(); }}
    role="presentation"
    class="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-client-title"
      class="bg-surface-base border border-white/10 border-t-gold-500/40 shadow-2xl p-6 sm:p-8 max-w-md w-full"
    >
      <div class="flex items-start justify-between gap-4 mb-6">
        <h2 id="create-client-title" class="font-display text-subheading text-bone">Nieuwe Klant</h2>
        <button
          type="button"
          onclick={closeCreateModal}
          disabled={creating}
          aria-label="Sluiten"
          class="w-8 h-8 flex items-center justify-center border border-white/10 bg-surface-low text-bone-muted hover:text-bone hover:border-white/25 transition-colors disabled:opacity-40"
        >
          <X size={16} />
        </button>
      </div>

      <form onsubmit={submitCreateClient} class="space-y-4">
        <div>
          <label for="create-client-name" class="block text-[11px] font-body uppercase tracking-wider text-bone-muted mb-2">Naam *</label>
          <input
            id="create-client-name"
            type="text"
            bind:value={createName}
            required
            placeholder="Voornaam Achternaam"
            class="w-full bg-surface-low border border-white/10 px-3 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500 [color-scheme:dark]"
          />
        </div>

        <div>
          <label for="create-client-phone" class="block text-[11px] font-body uppercase tracking-wider text-bone-muted mb-2">Telefoonnummer</label>
          <input
            id="create-client-phone"
            type="tel"
            bind:value={createPhone}
            placeholder="06 12345678"
            pattern="[0-9\s\-+()]{6,20}"
            title="Voer een geldig telefoonnummer in (bijv. 06 12345678)"
            class="w-full bg-surface-low border border-white/10 px-3 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500 [color-scheme:dark]"
          />
        </div>

        <div>
          <label for="create-client-email" class="block text-[11px] font-body uppercase tracking-wider text-bone-muted mb-2">E-mailadres</label>
          <input
            id="create-client-email"
            type="email"
            bind:value={createEmail}
            placeholder="klant@voorbeeld.nl"
            class="w-full bg-surface-low border border-white/10 px-3 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500 [color-scheme:dark]"
          />
        </div>

        <div>
          <label for="create-client-notes" class="block text-[11px] font-body uppercase tracking-wider text-bone-muted mb-2">Vaste klantnotities</label>
          <textarea
            id="create-client-notes"
            bind:value={createNotes}
            rows="3"
            placeholder="Bijv. vaste coupe, voorkeur barber..."
            class="w-full bg-surface-low border border-white/10 px-3 py-2.5 text-sm font-body text-bone focus:outline-none focus:border-gold-500 resize-none [color-scheme:dark]"
          ></textarea>
        </div>

        {#if createError}
          <div class="border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs font-body text-red-300">
            {createError}
          </div>
        {/if}

        <div class="flex justify-end gap-3 pt-4 border-t border-white/10">
          <button
            type="button"
            onclick={closeCreateModal}
            class="px-4 py-2 text-sm font-body text-bone-muted hover:text-bone"
          >
            Annuleren
          </button>
          <button
            type="submit"
            disabled={creating}
            class="px-4 py-2 bg-gold-500 text-surface text-sm font-body font-medium hover:bg-gold-600 transition-colors disabled:opacity-50"
          >
            {creating ? 'Opslaan...' : 'Klant opslaan'}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

<!-- Client Detail Modal -->
<ClientDetailModal
  clientId={activeClientId}
  initialClient={activeInitialClient}
  {canManageClients}
  services={data.services ?? []}
  staff={data.staff ?? []}
  openingHours={data.openingHours ?? []}
  staffSchedules={data.staffSchedules ?? []}
  onClose={closeDetailModal}
  onScheduleSingle={scheduleForClient}
  onClientUpdated={handleClientUpdated}
  onClientDeleted={handleClientDeleted}
  onAppointmentsChanged={handleAppointmentsChanged}
/>
