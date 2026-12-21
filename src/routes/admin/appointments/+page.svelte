<script lang="ts">
  import { onMount } from 'svelte';
  import { browser } from '$app/environment';
  import { replaceState } from '$app/navigation';
  import WeekCalendar from '$lib/components/admin/WeekCalendar.svelte';
  import { toast } from '$lib/stores/toast';
  import { AlertTriangle, ArrowUpDown, CalendarOff, Clock3, Eye, EyeOff, Pencil, Search, UserRound, X } from 'lucide-svelte';
  import {
    buildDayTimeline,
    formatDurationDutch,
    getEffectiveWorkWindow,
    minutesToTime,
    type TimelineItem
  } from '$lib/utils/calendar-gaps';

  let { data } = $props();

  // ── Accumulated appointment data ──
  let allAppointments = $state<any[]>([]);
  let allTimeOff = $state<any[]>([]);
  let loadedRanges = $state<{ start: string; end: string }[]>([]);
  let isLoadingCalendar = $state(false);
  let isLoadingMore = $state(false);
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  let appointmentIds = $state(new Set<number>());
  let initialDataLoaded = $state(false);

  // ── Infinite scroll pagination ──
  let nextCursor = $state<string | null>(null);
  let hasMore = $state(false);
  let loadMoreRef = $state<HTMLDivElement | null>(null);

  // Use refs to avoid reactive dependencies in observer callback
  let hasMoreRef = $state({ value: false });
  let isLoadingMoreRef = $state({ value: false });

  // Keep refs in sync
  $effect(() => {
    hasMoreRef.value = hasMore;
  });

  $effect(() => {
    isLoadingMoreRef.value = isLoadingMore;
  });

  $effect(() => {
    if (!initialDataLoaded) {
      allAppointments = data.appointments;
      allTimeOff = data.timeOff ?? [];
      appointmentIds = new Set<number>(data.appointments.map((a: any) => a.id));
      nextCursor = data.nextCursor || null;
      hasMore = data.hasMore || false;
      initialDataLoaded = true;
    }
  });

  // ── Infinite scroll observer setup ──
  // Re-setup observer when switching to list view
  $effect(() => {
    let observer: IntersectionObserver | null = null;

    if (viewMode === 'list' && listPreset === 'all' && loadMoreRef) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries[0].isIntersecting && hasMoreRef.value && !isLoadingMoreRef.value) {
            loadMore();
          }
        },
        { rootMargin: '200px' }
      );

      observer.observe(loadMoreRef);
    }

    return () => observer?.disconnect();
  });

  // ── View state ──
  // Ingelogde gebruiker komt uit de admin-layout data ("Mijn afspraken" = staffId === user.id).
  const currentUserId: number | null = data.user?.id ?? null;
  const canEditAppointments = data.user?.role === 'owner' || data.user?.role === 'manager';
  const currentUserIsBarber = Boolean(data.user?.isBarber);
  const barberSelectHasMe = (data.staff as any[]).some((s) => s.id === currentUserId);
  let viewMode = $state<'list' | 'calendar' | 'person'>('calendar');

  // View-voorkeur bewaren binnen de sessie
  if (browser) {
    const savedView = sessionStorage.getItem('admin-appointments-view');
    if (savedView === 'list' || savedView === 'calendar' || savedView === 'person') {
      viewMode = savedView;
    }
  }
  $effect(() => {
    if (browser) sessionStorage.setItem('admin-appointments-view', viewMode);
  });
  let showNewAppointmentForm = $state(false);

  // ── Filters ──
  let filterStatus = $state('all');
  let showCancelled = $state(false);
  let showFreeSlots = $state(true);
  let filterBarber = $state('all');
  let searchQuery = $state('');
  let pendingPreferredTime = $state<string | null>(null);

  let calendarActiveStaffId = $derived.by<number | null>(() => {
    if (filterBarber !== 'all') return Number(filterBarber);
    if ((data.staff as any[]).length === 1) return (data.staff as any[])[0].id;
    return null;
  });

  // ── Lijst-periode & sortering ──
  type ListPreset = 'today' | 'this_week' | 'next_7' | 'this_month' | 'last_month' | 'all' | 'custom';
  const listPresetLabels: { key: Exclude<ListPreset, 'custom'>; label: string }[] = [
    { key: 'today', label: 'Vandaag' },
    { key: 'this_week', label: 'Deze week' },
    { key: 'next_7', label: 'Komende 7 dagen' },
    { key: 'this_month', label: 'Deze maand' },
    { key: 'last_month', label: 'Afgelopen maand' },
    { key: 'all', label: 'Alles' }
  ];

  function computePresetRange(preset: ListPreset): { start: string; end: string } | null {
    const now = new Date();
    const today = formatDateKey(now);
    if (preset === 'today') return { start: today, end: today };
    if (preset === 'this_week') {
      const start = personMonday(today);
      return { start, end: personAddDays(start, 6) };
    }
    if (preset === 'next_7') return { start: today, end: personAddDays(today, 6) };
    if (preset === 'this_month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return { start: formatDateKey(start), end: formatDateKey(end) };
    }
    if (preset === 'last_month') {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return { start: formatDateKey(start), end: formatDateKey(end) };
    }
    return null;
  }

  const initialListRange = computePresetRange('this_week')!;
  let listPreset = $state<ListPreset>('this_week');
  let listStartDate = $state<string>(initialListRange.start);
  let listEndDate = $state<string>(initialListRange.end);
  let listSort = $state<'asc' | 'desc'>('asc');

  // ── Form state ──
  type ClientOption = {
    id: number;
    name: string;
    email: string | null;
    phone: string | null;
    notes: string | null;
  };
  let selectedServiceId = $state<number | null>(null);
  let selectedStaffId = $state<number | null>(null);
  let appointmentDate = $state('');
  let appointmentTime = $state('');
  let selectedClientId = $state<number | null>(null);
  let selectedClient = $state<ClientOption | null>(null);
  let clientSearchQuery = $state('');
  let clientSearchResults = $state<ClientOption[]>([]);
  let searchingClients = $state(false);
  let showClientDropdown = $state(false);
  let activeClientIndex = $state(-1);
  let clientSearchTimeout: ReturnType<typeof setTimeout> | null = null;
  let clientSearchRequestId = 0;
  let clientName = $state('');
  let clientEmail = $state('');
  let clientPhone = $state('');
  let notes = $state('');
  let selectedAddOnIds = $state<number[]>([]);
  let isSubmitting = $state(false);
  let availableSlots = $state<{ time: string; available: boolean }[]>([]);
  let loadingSlots = $state(false);

  function applySelectedClient(client: ClientOption) {
    selectedClientId = client.id;
    selectedClient = client;
    clientName = client.name;
    clientEmail = client.email ?? '';
    clientPhone = client.phone ?? '';
    clientSearchQuery = '';
    clientSearchResults = [];
    showClientDropdown = false;
    activeClientIndex = -1;
  }

  function clearSelectedClient() {
    selectedClientId = null;
    selectedClient = null;
    clientSearchQuery = '';
    clientSearchResults = [];
    showClientDropdown = false;
    activeClientIndex = -1;
  }

  function handleClientSearchInput() {
    if (clientSearchTimeout) clearTimeout(clientSearchTimeout);
    const q = clientSearchQuery.trim();
    if (!q) {
      clientSearchResults = [];
      showClientDropdown = false;
      searchingClients = false;
      activeClientIndex = -1;
      return;
    }

    showClientDropdown = true;
    searchingClients = true;
    clientSearchTimeout = setTimeout(async () => {
      const reqId = ++clientSearchRequestId;
      try {
        const res = await fetch(`/admin/api/clients?mode=autocomplete&q=${encodeURIComponent(q)}&limit=8`);
        if (reqId !== clientSearchRequestId) return;
        if (res.ok) {
          const result = await res.json();
          clientSearchResults = result.clients ?? [];
          activeClientIndex = clientSearchResults.length > 0 ? 0 : -1;
        } else {
          clientSearchResults = [];
        }
      } catch {
        if (reqId === clientSearchRequestId) clientSearchResults = [];
      } finally {
        if (reqId === clientSearchRequestId) searchingClients = false;
      }
    }, 200);
  }

  function handleClientSearchKeydown(event: KeyboardEvent) {
    if (!showClientDropdown) return;
    if (event.key === 'Escape') {
      showClientDropdown = false;
      activeClientIndex = -1;
      return;
    }
    if (clientSearchResults.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      activeClientIndex = (activeClientIndex + 1) % clientSearchResults.length;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      activeClientIndex = (activeClientIndex - 1 + clientSearchResults.length) % clientSearchResults.length;
    } else if (event.key === 'Enter' && activeClientIndex >= 0) {
      event.preventDefault();
      applySelectedClient(clientSearchResults[activeClientIndex]);
    }
  }

  onMount(() => {
    if (data.preselectedClient) {
      showNewAppointmentForm = true;
      applySelectedClient(data.preselectedClient as ClientOption);
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('clientId');
      replaceState(cleanUrl.pathname + cleanUrl.search, {});
    }
  });

  // ── Services gesplitst: behandelingen vs extras ──
  // Extras zijn services met category === 'extra' en worden apart gekozen,
  // niet als hoofdbehandeling.
  let treatmentServices = $derived(
    (data.services as any[]).filter((s) => s.category !== 'extra')
  );
  let extraServices = $derived(
    (data.services as any[]).filter((s) => s.category === 'extra')
  );

  let selectedAddOnTotalPrice = $derived(
    selectedAddOnIds.reduce((sum, id) => {
      const ex = extraServices.find((s) => s.id === id);
      return sum + (ex ? Number(ex.price) : 0);
    }, 0)
  );
  let selectedAddOnTotalDuration = $derived(
    selectedAddOnIds.reduce((sum, id) => {
      const ex = extraServices.find((s) => s.id === id);
      return sum + (ex ? ex.duration : 0);
    }, 0)
  );

  function toggleAddOn(id: number) {
    if (selectedAddOnIds.includes(id)) {
      selectedAddOnIds = selectedAddOnIds.filter((x) => x !== id);
    } else {
      selectedAddOnIds = [...selectedAddOnIds, id];
    }
  }

  // ── Detail modal ──
  let selectedAppointment = $state<any | null>(null);
  let showDetailModal = $state(false);

  // ── Tooltip state ──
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

  const statusLabels: Record<string, string> = {
    confirmed: 'Bevestigd',
    completed: 'Afgerond',
    cancelled: 'Geannuleerd',
    no_show: 'Niet Verschenen'
  };

  const statusColors: Record<string, string> = {
    confirmed: 'text-gold-500',
    completed: 'text-green-500',
    cancelled: 'text-red-400',
    no_show: 'text-bone-muted'
  };

  const statusBadgeBg: Record<string, string> = {
    confirmed: 'bg-gold-500/10 border-gold-500/20',
    completed: 'bg-green-500/10 border-green-500/20',
    cancelled: 'bg-red-500/10 border-red-500/20',
    no_show: 'bg-bone-muted/10 border-bone-muted/20'
  };

  // ── Derived filtered list ──
  let filteredAppointments = $derived(
    allAppointments.filter((a: any) => {
      if (filterStatus === 'all') {
        if (!showCancelled && a.status === 'cancelled') return false;
      } else if (a.status !== filterStatus) {
        return false;
      }
      if (filterBarber !== 'all' && String(a.staffId) !== filterBarber) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = [
          a.clientName,
          a.clientEmail,
          a.clientPhone,
          a.serviceName,
          a.barberName,
          a.timeSlot
        ].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
  );

  // ── Per-persoon kolommen (week/dag) ──
  // Eén kolom per barber (uit data.staff), chronologisch gesorteerd, binnen de
  // gekozen periode: week (ma–zo) of één dag, navigeerbaar zoals de weekkalender.
  // Afspraken zonder barber krijgen alleen een kolom als ze bestaan.
  let selectedPersonIndex = $state(0);
  let personMode = $state<'week' | 'day'>('week');
  let personAnchor = $state(formatDateKey(new Date()));

  function personAddDays(dateKey: string, days: number): string {
    const d = new Date(dateKey + 'T00:00:00');
    d.setDate(d.getDate() + days);
    return formatDateKey(d);
  }

  function personMonday(dateKey: string): string {
    const d = new Date(dateKey + 'T00:00:00');
    const day = d.getDay();
    return personAddDays(dateKey, day === 0 ? -6 : 1 - day);
  }

  let personRange = $derived.by(() => {
    if (personMode === 'day') return { start: personAnchor, end: personAnchor };
    const start = personMonday(personAnchor);
    return { start, end: personAddDays(start, 6) };
  });

  let personRangeLabel = $derived.by(() => {
    if (personMode === 'day') {
      return new Date(personAnchor + 'T00:00:00').toLocaleDateString('nl-NL', {
        weekday: 'long', day: 'numeric', month: 'long'
      });
    }
    const fmt = (key: string) =>
      new Date(key + 'T00:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
    return `${fmt(personRange.start)} – ${fmt(personRange.end)}`;
  });

  let personColumns = $derived((() => {
    const byTime = (a: any, b: any) => `${a.date}T${a.timeSlot}`.localeCompare(`${b.date}T${b.timeSlot}`);
    const inRange = (a: any) => a.date >= personRange.start && a.date <= personRange.end;
    const dayDate = personMode === 'day' ? new Date(personAnchor + 'T00:00:00') : null;
    const personDayOfWeek = dayDate ? (dayDate.getDay() === 0 ? 7 : dayDate.getDay()) : null;

    const buildTimelineForColumn = (colStaffId: number | null, colAppointments: any[], colTimeOff: any[]) => {
      if (personMode !== 'day' || personDayOfWeek === null || colStaffId === null) return null;
      const workWindow = getEffectiveWorkWindow(
        personDayOfWeek,
        data.openingHours ?? [],
        data.staffSchedules ?? [],
        colStaffId
      );
      const dayClosures = (data.shopClosures ?? []).filter(
        (c: any) => c.startDate <= personAnchor && c.endDate >= personAnchor
      );
      return buildDayTimeline({
        workWindow,
        appointments: colAppointments,
        timeOff: colTimeOff,
        shopClosures: dayClosures,
        showFreeSlots
      });
    };

    const buildWeekTimelinesForColumn = (colStaffId: number | null, colAppointments: any[], colTimeOff: any[]) => {
      if (personMode !== 'week' || colStaffId === null) return null;
      const days: {
        dateKey: string;
        label: string;
        fullDayTimeOff: any[];
        fullDayShopClosures: any[];
        items: TimelineItem<any>[];
      }[] = [];

      for (let i = 0; i < 7; i++) {
        const dateKey = personAddDays(personRange.start, i);
        const dateObj = new Date(dateKey + 'T00:00:00');
        const dayOfWeek = dateObj.getDay() === 0 ? 7 : dateObj.getDay();
        const workWindow = getEffectiveWorkWindow(
          dayOfWeek,
          data.openingHours ?? [],
          data.staffSchedules ?? [],
          colStaffId
        );
        const dayAppts = colAppointments.filter((a: any) => a.date === dateKey);
        const dayTimeOff = colTimeOff.filter((entry: any) => entry.startDate <= dateKey && entry.endDate >= dateKey);
        const dayClosures = (data.shopClosures ?? []).filter(
          (c: any) => c.startDate <= dateKey && c.endDate >= dateKey
        );
        const timeline = buildDayTimeline({
          workWindow,
          appointments: dayAppts,
          timeOff: dayTimeOff,
          shopClosures: dayClosures,
          showFreeSlots
        });

        if (
          timeline.items.length > 0 ||
          timeline.fullDayTimeOff.length > 0 ||
          timeline.fullDayShopClosures.length > 0
        ) {
          days.push({
            dateKey,
            label: dateObj.toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }),
            fullDayTimeOff: timeline.fullDayTimeOff,
            fullDayShopClosures: timeline.fullDayShopClosures,
            items: timeline.items
          });
        }
      }

      return days;
    };

    const columns: {
      id: number | null;
      name: string;
      role: string;
      appointments: any[];
      timeOff: any[];
      dayTimeline: { fullDayTimeOff: any[]; fullDayShopClosures: any[]; items: TimelineItem<any>[]; totalFreeMinutes: number } | null;
      weekDays: { dateKey: string; label: string; fullDayTimeOff: any[]; fullDayShopClosures: any[]; items: TimelineItem<any>[] }[] | null;
    }[] = (data.staff as any[]).map((s: any) => {
      const colAppointments = filteredAppointments.filter((a: any) => a.staffId === s.id && inRange(a)).sort(byTime);
      const colTimeOff = allTimeOff.filter((entry: any) => entry.staffId === s.id && entry.startDate <= personRange.end && entry.endDate >= personRange.start);
      return {
        id: s.id,
        name: s.displayName,
        role: s.role,
        appointments: colAppointments,
        timeOff: colTimeOff,
        dayTimeline: buildTimelineForColumn(s.id, colAppointments, colTimeOff),
        weekDays: buildWeekTimelinesForColumn(s.id, colAppointments, colTimeOff)
      };
    });

    // Former employees are absent from booking selectors, but their historical
    // appointments must still have a column when browsing an earlier period.
    for (const appointment of filteredAppointments.filter(inRange)) {
      if (appointment.staffId == null || columns.some(column => column.id === appointment.staffId)) continue;
      columns.push({
        id: appointment.staffId,
        name: appointment.barberName || 'Voormalige medewerker',
        role: 'voormalig',
        appointments: filteredAppointments.filter(a => a.staffId === appointment.staffId && inRange(a)).sort(byTime),
        timeOff: [],
        dayTimeline: null,
        weekDays: null
      });
    }

    const unassigned = filteredAppointments
      .filter((a: any) => (a.staffId === null || a.staffId === undefined) && inRange(a))
      .sort(byTime);
    if (unassigned.length > 0) {
      columns.push({ id: null, name: 'Geen voorkeur', role: 'overig', appointments: unassigned, timeOff: [], dayTimeline: null, weekDays: null });
    }

    return columns;
  })());
  let mobileColumn = $derived(
    personColumns.length > 0 ? personColumns[Math.min(selectedPersonIndex, personColumns.length - 1)] : null
  );

  // ── Stats ──
  // ── Lijst-periodefiltering, samenvatting & groepering ──
  let listPeriodBase = $derived(
    allAppointments.filter((a: any) => {
      if (filterBarber !== 'all' && String(a.staffId) !== filterBarber) return false;
      if (listStartDate && a.date < listStartDate) return false;
      if (listEndDate && a.date > listEndDate) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = [
          a.clientName,
          a.clientEmail,
          a.clientPhone,
          a.serviceName,
          a.barberName,
          a.timeSlot
        ].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
  );

  let listAppointments = $derived(
    filteredAppointments.filter((a: any) => {
      if (listStartDate && a.date < listStartDate) return false;
      if (listEndDate && a.date > listEndDate) return false;
      return true;
    })
  );

  let listStats = $derived.by(() => {
    let confirmed = 0;
    let completed = 0;
    let cancelledOrNoShow = 0;
    for (const appt of listPeriodBase) {
      if (appt.status === 'confirmed') confirmed++;
      else if (appt.status === 'completed') completed++;
      else if (appt.status === 'cancelled' || appt.status === 'no_show') cancelledOrNoShow++;
    }
    return {
      visible: listAppointments.length,
      confirmed,
      completed,
      cancelledOrNoShow
    };
  });

  // ── Grouped list for card view ──
  let groupedAppointments = $derived((() => {
    const groups = new Map<string, any[]>();
    const sorted = [...listAppointments].sort((a: any, b: any) => {
      const da = `${a.date}T${a.timeSlot}`;
      const db = `${b.date}T${b.timeSlot}`;
      return listSort === 'asc' ? da.localeCompare(db) : db.localeCompare(da);
    });

    for (const appt of sorted) {
      const key = formatDate(appt.date);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(appt);
    }

    const today = formatDate(new Date());
    const tomorrow = formatDate(new Date(Date.now() + 86400000));

    const result: [string, any[]][] = [];
    for (const [key, list] of groups) {
      let label = key;
      if (key === today) label = 'Vandaag';
      else if (key === tomorrow) label = 'Morgen';
      result.push([label, list]);
    }
    return result;
  })());

  const todayKey = formatDateKey(new Date());
  let todayCount = $derived(allAppointments.filter((a: any) => a.date === todayKey).length);
  let confirmedCount = $derived(allAppointments.filter((a: any) => a.status === 'confirmed').length);

  // ── Data loading ──
  function formatDateKey(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function isRangeLoaded(start: string, end: string): boolean {
    // Check if this exact range or a superset range is already loaded
    return loadedRanges.some(r => r.start <= start && r.end >= end);
  }

  function mergeRanges(ranges: { start: string; end: string }[]): { start: string; end: string }[] {
    if (ranges.length === 0) return [];
    const sorted = ranges.sort((a, b) => a.start.localeCompare(b.start));
    const merged: { start: string; end: string }[] = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      const last = merged[merged.length - 1];
      const current = sorted[i];
      // Merge if ranges overlap or are adjacent
      if (current.start <= last.end) {
        last.end = current.end > last.end ? current.end : last.end;
      } else {
        merged.push(current);
      }
    }
    return merged;
  }

  async function loadRange(start: string, end: string) {
    if (isRangeLoaded(start, end)) return;
    isLoadingCalendar = true;
    try {
      const res = await fetch(`/admin/api/appointments?startDate=${start}&endDate=${end}&limit=500`);
      if (res.ok) {
        const payload = await res.json();
        if (payload.appointments) {
          const newOnes = payload.appointments.filter((a: any) => !appointmentIds.has(a.id));
          if (newOnes.length > 0) {
            allAppointments = [...allAppointments, ...newOnes];
            newOnes.forEach((a: any) => appointmentIds.add(a.id));
          }
          // Merge overlapping ranges
          loadedRanges = mergeRanges([...loadedRanges, { start, end }]);
        }
        if (payload.timeOff) {
          const mergedTimeOff = new Map(allTimeOff.map((entry: any) => [entry.id, entry]));
          payload.timeOff.forEach((entry: any) => mergedTimeOff.set(entry.id, entry));
          allTimeOff = Array.from(mergedTimeOff.values());
        }
      }
    } catch (e) {
      console.error('Fout bij laden afspraken:', e);
    }
    isLoadingCalendar = false;
  }

  async function loadMore() {
    if (!hasMore || isLoadingMore || !nextCursor) return;
    isLoadingMore = true;
    try {
      const res = await fetch(`/admin/api/appointments?cursor=${nextCursor}`);
      if (res.ok) {
        const payload = await res.json();
        if (payload.appointments) {
          const newOnes = payload.appointments.filter((a: any) => !appointmentIds.has(a.id));
          if (newOnes.length > 0) {
            allAppointments = [...allAppointments, ...newOnes];
            newOnes.forEach((a: any) => appointmentIds.add(a.id));
          }
          nextCursor = payload.nextCursor || null;
          hasMore = payload.hasMore || false;
        }
      }
    } catch (e) {
      console.error('Fout bij laden meer afspraken:', e);
    }
    isLoadingMore = false;
  }

  let pendingWeekLoad: { start: string; end: string } | null = null;
  let weekLoadTimeout: ReturnType<typeof setTimeout> | null = null;

  async function handleWeekChange(start: string, end: string) {
    // Debounce rapid week changes
    if (weekLoadTimeout) clearTimeout(weekLoadTimeout);
    pendingWeekLoad = { start, end };
    weekLoadTimeout = setTimeout(async () => {
      if (pendingWeekLoad) {
        await loadRange(pendingWeekLoad.start, pendingWeekLoad.end);
        pendingWeekLoad = null;
      }
    }, 150);
  }

  // ── Per-persoon periode-navigatie (week/dag) ──
  function personShift(direction: number) {
    personAnchor = personAddDays(personAnchor, personMode === 'week' ? direction * 7 : direction);
    handleWeekChange(personRange.start, personRange.end);
  }

  function personGoToday() {
    personAnchor = formatDateKey(new Date());
    handleWeekChange(personRange.start, personRange.end);
  }

  function setPersonMode(mode: 'week' | 'day') {
    if (personMode === mode) return;
    // Week → dag: start op de maandag van de getoonde week, niet op de navigatie-anchor.
    if (mode === 'day' && personMode === 'week') {
      personAnchor = personRange.start;
    }
    personMode = mode;
    handleWeekChange(personRange.start, personRange.end);
  }

  function openPersonView() {
    viewMode = 'person';
    handleWeekChange(personRange.start, personRange.end);
  }

  function openListView() {
    viewMode = 'list';
    if (listStartDate && listEndDate && listStartDate <= listEndDate) {
      void loadRange(listStartDate, listEndDate);
    }
  }

  function applyListPreset(preset: Exclude<ListPreset, 'custom'>) {
    listPreset = preset;
    const range = computePresetRange(preset);
    if (range) {
      listStartDate = range.start;
      listEndDate = range.end;
      void loadRange(range.start, range.end);
    } else {
      listStartDate = '';
      listEndDate = '';
    }
  }

  function handleCustomDateChange() {
    listPreset = 'custom';
    if (listStartDate && listEndDate && listStartDate <= listEndDate) {
      void loadRange(listStartDate, listEndDate);
    }
  }

  // Opgeslagen view: huidige periode direct laden bij herstel
  if (browser && viewMode === 'person') {
    void loadRange(personRange.start, personRange.end);
  } else if (browser && viewMode === 'list' && listStartDate && listEndDate) {
    void loadRange(listStartDate, listEndDate);
  }

  // ── Actions ──
  async function updateStatus(id: number, status: string) {
    const res = await fetch('/admin/api/appointments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status })
    });
    if (!res.ok) {
      toast.error('Status kon niet worden bijgewerkt');
      return;
    }
    // Lokale update — geen reload of invalidate.
    allAppointments = allAppointments.map((a: any) =>
      a.id === id ? { ...a, status } : a
    );
    if (selectedAppointment?.id === id) {
      selectedAppointment = { ...selectedAppointment, status };
    }
    const label = statusLabels[status] || status;
    toast.success(`Afspraak gemarkeerd als ${label.toLowerCase()}`);
  }

  function toggleForm() {
    showNewAppointmentForm = !showNewAppointmentForm;
    if (showNewAppointmentForm) {
      selectedServiceId = null;
      selectedStaffId = null;
      appointmentDate = '';
      appointmentTime = '';
      clearSelectedClient();
      clientName = '';
      clientEmail = '';
      clientPhone = '';
      notes = '';
      selectedAddOnIds = [];
      availableSlots = [];
      pendingPreferredTime = null;
      lastFetchKey = '';
      isSubmitting = false;
    }
  }

  function openNewAppointmentAtSlot(slot: { date: string; startTime: string; staffId: number | null }) {
    showNewAppointmentForm = true;
    selectedServiceId = selectedServiceId ?? (treatmentServices[0]?.id ?? null);
    selectedStaffId = slot.staffId ?? ((data.staff as any[]).length === 1 ? (data.staff as any[])[0].id : null);
    appointmentDate = slot.date;
    appointmentTime = '';
    pendingPreferredTime = slot.startTime;
    clearSelectedClient();
    clientName = '';
    clientEmail = '';
    clientPhone = '';
    notes = '';
    selectedAddOnIds = [];
    availableSlots = [];
    lastFetchKey = '';
    isSubmitting = false;
    if (browser) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function openDetail(appt: any) {
    selectedAppointment = appt;
    showDetailModal = true;
  }

  function closeDetail() {
    showDetailModal = false;
    selectedAppointment = null;
    editingAppointment = false;
  }

  // ── Appointment editing ──
  let editingAppointment = $state(false);
  let editServiceId = $state<number | null>(null);
  let editStaffId = $state<number | null>(null);
  let editDate = $state('');
  let editTime = $state('');
  let editAddOnDuration = $state(0);
  let editSlots = $state<{ time: string; available: boolean }[]>([]);
  let loadingEditSlots = $state(false);
  let savingEdit = $state(false);
  let editError = $state('');

  async function fetchEditAvailability() {
    if (!selectedAppointment || !editDate || !editServiceId || !editStaffId) {
      editSlots = [];
      return;
    }
    loadingEditSlots = true;
    editError = '';
    try {
      const service = treatmentServices.find((item: any) => item.id === editServiceId);
      const duration = (service?.duration ?? 30) + editAddOnDuration;
      const response = await fetch(`/api/availability?date=${editDate}&staffId=${editStaffId}&serviceId=${editServiceId}&duration=${duration}&excludeAppointmentId=${selectedAppointment.id}`);
      const result = await response.json();
      editSlots = response.ok ? (result.slots ?? []) : [];
      if (result.unavailable) editError = 'Deze medewerker is afwezig op deze datum.';
      if (!editSlots.some((slot) => slot.time === editTime && slot.available)) editTime = '';
    } catch {
      editSlots = [];
      editError = 'Beschikbare tijden konden niet worden geladen.';
    } finally {
      loadingEditSlots = false;
    }
  }

  async function startEditingAppointment() {
    if (!selectedAppointment || !canEditAppointments) return;
    editServiceId = selectedAppointment.serviceId;
    editStaffId = selectedAppointment.staffId;
    editDate = selectedAppointment.date;
    editTime = selectedAppointment.timeSlot.slice(0, 5);
    editAddOnDuration = 0;
    editError = '';
    editingAppointment = true;
    try {
      const response = await fetch(`/admin/api/appointments?id=${selectedAppointment.id}`);
      if (response.ok) {
        const details = await response.json();
        editAddOnDuration = details.addOnDuration ?? 0;
      }
    } catch {
      // The server remains authoritative if detail loading fails.
    }
    await fetchEditAvailability();
  }

  async function saveAppointmentEdit() {
    if (!selectedAppointment || !editServiceId || !editStaffId || !editDate || !editTime) {
      editError = 'Vul behandeling, barber, datum en tijdstip in.';
      return;
    }
    savingEdit = true;
    editError = '';
    try {
      const response = await fetch('/admin/api/appointments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedAppointment.id,
          serviceId: editServiceId,
          staffId: editStaffId,
          date: editDate,
          timeSlot: editTime
        })
      });
      const result = await response.json();
      if (!response.ok) {
        editError = result.error || 'Afspraak kon niet worden gewijzigd.';
        return;
      }
      const updated = { ...selectedAppointment, ...result.appointment };
      allAppointments = allAppointments.map((appointment: any) => appointment.id === updated.id ? updated : appointment);
      selectedAppointment = updated;
      editingAppointment = false;
      toast.success('Afspraak bijgewerkt');
    } catch {
      editError = 'Afspraak kon niet worden gewijzigd.';
    } finally {
      savingEdit = false;
    }
  }

  // ── Availability ──
  // Recheck the complete treatment duration whenever the selection changes.
  let lastFetchKey = $state('');
  $effect(() => {
    const key = `${appointmentDate}|${selectedServiceId ?? ''}|${selectedStaffId ?? ''}|${selectedAddOnTotalDuration}`;
    if (key === lastFetchKey) return;
    lastFetchKey = key;
    fetchAvailability();
  });

  let availabilityRequestId = 0;
  async function fetchAvailability() {
    const requestId = ++availabilityRequestId;
    appointmentTime = "";
    availableSlots = [];
    if (!appointmentDate) {
      availableSlots = [];
      loadingSlots = false;
      return;
    }
    loadingSlots = true;
    try {
      const staffIdParam = selectedStaffId !== null ? `&staffId=${selectedStaffId}` : '&allBarbers=true';
      const serviceIdParam = selectedServiceId !== null ? `&serviceId=${selectedServiceId}` : '';
      const service = treatmentServices.find((s) => s.id === selectedServiceId);
      const duration = (service?.duration ?? 30) + selectedAddOnTotalDuration;
      const res = await fetch(`/api/availability?date=${appointmentDate}${staffIdParam}${serviceIdParam}&duration=${duration}`);
      if (requestId !== availabilityRequestId) return;
      if (res.ok) {
        const slotData = await res.json();
        if (requestId !== availabilityRequestId) return;
        availableSlots = slotData.slots || [];
        if (pendingPreferredTime) {
          const target = pendingPreferredTime.slice(0, 5);
          const matched = availableSlots.find((s) => s.available && s.time.slice(0, 5) === target);
          if (matched) appointmentTime = matched.time;
          pendingPreferredTime = null;
        }
      } else {
        availableSlots = [];
      }
    } catch {
      if (requestId !== availabilityRequestId) return;
      availableSlots = [];
    }
    loadingSlots = false;
  }

  function selectTime(time: string) {
    appointmentTime = time;
  }

  async function createAppointment(event: Event) {
    event.preventDefault();
    isSubmitting = true;

    if (!selectedServiceId) {
      toast.error('Selecteer een behandeling');
      isSubmitting = false;
      return;
    }
    if (!appointmentDate) {
      toast.error('Selecteer een datum');
      isSubmitting = false;
      return;
    }
    if (!appointmentTime) {
      toast.error('Selecteer een tijdstip');
      isSubmitting = false;
      return;
    }
    if (!clientName.trim()) {
      toast.error('Voer een klantnaam in');
      isSubmitting = false;
      return;
    }
    if (clientPhone.trim() && !/^[\d\s\-+()]{6,20}$/.test(clientPhone)) {
      toast.error('Voer een geldig telefoonnummer in (bijv. 06 12345678)');
      isSubmitting = false;
      return;
    }

    try {
      const response = await fetch('/admin/api/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceId: selectedServiceId,
          staffId: selectedStaffId || undefined,
          clientId: selectedClientId ?? undefined,
          date: appointmentDate,
          timeSlot: appointmentTime,
          clientName,
          clientEmail: clientEmail || undefined,
          clientPhone: clientPhone || undefined,
          notes: notes || undefined,
          addOnIds: selectedAddOnIds.length > 0 ? selectedAddOnIds : undefined
        })
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.issues && result.issues.length > 0) {
          toast.error(result.issues.map((i: any) => i.message).join('. '));
        } else {
          toast.error(result.error || 'Er is iets misgegaan');
        }
        isSubmitting = false;
        return;
      }
      // Nieuwe afspraak lokaal toevoegen — geen reload of invalidate.
      if (result.appointment) {
        const appt = result.appointment;
        if (!appointmentIds.has(appt.id)) {
          allAppointments = [appt, ...allAppointments];
          appointmentIds.add(appt.id);
        }
      }
      toast.success('Afspraak succesvol aangemaakt');
      isSubmitting = false;
      toggleForm();
    } catch {
      toast.error('Er is iets misgegaan bij het aanmaken van de afspraak');
      isSubmitting = false;
    }
  }

  function formatSlotTime(time: string): string {
    const [h, m] = time.split(':').map(Number);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function formatDate(dateValue: any): string {
    if (!dateValue) return '';
    if (typeof dateValue === 'string') {
      // Converteer YYYY-MM-DD naar DD-MM-YYYY
      const [year, month, day] = dateValue.split('-');
      return `${day}-${month}-${year}`;
    }
    if (dateValue instanceof Date) {
      const day = String(dateValue.getDate()).padStart(2, '0');
      const month = String(dateValue.getMonth() + 1).padStart(2, '0');
      const year = dateValue.getFullYear();
      return `${day}-${month}-${year}`;
    }
    return String(dateValue);
  }

  function formatTimeOffPeriod(entry: any): string {
    if (entry.startTime && entry.endTime) {
      return `${formatDate(entry.startDate)} · ${entry.startTime.slice(0, 5)} - ${entry.endTime.slice(0, 5)}`;
    }
    return entry.startDate === entry.endDate
      ? formatDate(entry.startDate)
      : `${formatDate(entry.startDate)} - ${formatDate(entry.endDate)}`;
  }
</script>

<svelte:head>
  <title>Afspraken — Cyrus Beheer</title>
</svelte:head>

<!-- Header -->
<div class="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
  <div>
    <h1 class="font-display text-heading text-bone">Afspraken</h1>
    <p class="text-bone-muted font-body text-sm mt-1">
      {data.appointments.length} totaal · {todayCount} vandaag · {confirmedCount} bevestigd
    </p>
  </div>

  <div class="flex flex-wrap items-center gap-3">
    <!-- View toggle -->
    <div class="flex bg-surface-base border border-white/10 overflow-hidden">
      <button
        onclick={() => viewMode = 'calendar'}
        class="px-4 py-2 text-sm font-body transition-colors {viewMode === 'calendar' ? 'bg-gold-500 text-surface' : 'text-bone hover:text-bone'}"
      >Kalender</button>
      <button
        onclick={openPersonView}
        class="px-4 py-2 text-sm font-body transition-colors {viewMode === 'person' ? 'bg-gold-500 text-surface' : 'text-bone hover:text-bone'}"
      >Per persoon</button>
      <button
        onclick={openListView}
        class="px-4 py-2 text-sm font-body transition-colors {viewMode === 'list' ? 'bg-gold-500 text-surface' : 'text-bone hover:text-bone'}"
      >Lijst</button>
    </div>

    <button
      onclick={toggleForm}
      class="px-4 py-2 bg-gold-500 text-surface text-sm font-body hover:bg-gold-600 transition-colors"
    >
      {showNewAppointmentForm ? 'Annuleren' : '+ Nieuwe Afspraak'}
    </button>
  </div>
</div>

<!-- New appointment form -->
{#if showNewAppointmentForm}
  <div class="bg-surface-base border border-white/5 p-6 mb-8">
    <h2 class="font-display text-subheading text-bone mb-4">Nieuwe Afspraak Inplannen</h2>

    <form onsubmit={createAppointment} class="grid md:grid-cols-2 gap-4">
      <div>
        <label for="appointment-service" class="block text-xs font-body text-bone-muted mb-2">Behandeling *</label>
        <select
          id="appointment-service"
          bind:value={selectedServiceId}
          class="w-full bg-surface-low border border-white/5 px-3 py-2 text-sm font-body text-bone focus:outline-none focus:border-gold-500"
          required
        >
          <option value="">Selecteer behandeling</option>
          {#each treatmentServices as service}
            <option value={service.id}>{service.name} – €{service.price} ({service.duration} min)</option>
          {/each}
        </select>
      </div>

      <div>
        <label for="appointment-staff" class="block text-xs font-body text-bone-muted mb-2">Barber (optioneel)</label>
        <select
          id="appointment-staff"
          bind:value={selectedStaffId}
          class="w-full bg-surface-low border border-white/5 px-3 py-2 text-sm font-body text-bone focus:outline-none focus:border-gold-500"
        >
          <option value="">Geen voorkeur</option>
          {#each data.staff as staffMember}
            <option value={staffMember.id}>{staffMember.displayName} ({staffMember.role})</option>
          {/each}
        </select>
      </div>

      <div>
        <label for="appointment-date" class="block text-xs font-body text-bone-muted mb-2">Datum *</label>
        <input
          id="appointment-date"
          type="date"
          bind:value={appointmentDate}
          min={new Date().toISOString().split('T')[0]}
          class="w-full bg-surface-low border border-white/5 px-3 py-2 text-sm font-body text-bone focus:outline-none focus:border-gold-500"
          required
        />
      </div>

      <div>
        <label for="appointment-time" class="block text-xs font-body text-bone-muted mb-2">Tijdstip *</label>
        {#if loadingSlots}
          <div class="flex items-center justify-center h-[42px] bg-surface-low border border-white/5 text-sm font-body text-bone-muted">Beschikbaarheid laden...</div>
        {:else if availableSlots.length === 0}
          <div class="flex items-center justify-center h-[42px] bg-surface-low border border-white/5 text-sm font-body text-bone-muted">
            {appointmentDate ? 'Geen tijden beschikbaar' : 'Selecteer eerst een datum'}
          </div>
        {:else}
          <select
            id="appointment-time"
            bind:value={appointmentTime}
            class="w-full bg-surface-low border border-white/5 px-3 py-2 text-sm font-body text-bone focus:outline-none focus:border-gold-500"
            required
          >
            <option value="">Selecteer tijdstip</option>
            {#each availableSlots as slot}
              {#if slot.available}
                <option value={slot.time}>{formatSlotTime(slot.time)}</option>
              {/if}
            {/each}
          </select>
        {/if}
      </div>

      <div class="md:col-span-2">
        <label for="appointment-client-lookup" class="block text-xs font-body text-bone-muted mb-2">
          Bestaande klant opzoeken (optioneel)
        </label>
        {#if selectedClient}
          <div class="flex items-start justify-between gap-3 bg-gold-500/10 border border-gold-500/30 px-3 py-2.5">
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <UserRound size={14} class="text-gold-500 shrink-0" />
                <span class="text-sm font-body text-bone font-medium truncate">{selectedClient.name}</span>
                <span class="text-[11px] font-body text-gold-500 uppercase tracking-wider">Gekoppelde klant</span>
              </div>
              <p class="text-xs font-body text-bone-muted mt-0.5 truncate">
                {[selectedClient.phone, selectedClient.email].filter(Boolean).join(' · ') || 'Geen extra contactgegevens'}
              </p>
              {#if selectedClient.notes}
                <p class="text-xs font-body text-bone/80 mt-1">Notitie: {selectedClient.notes}</p>
              {/if}
            </div>
            <button
              type="button"
              onclick={clearSelectedClient}
              class="inline-flex items-center gap-1 px-2 py-1 text-xs font-body text-bone-muted hover:text-bone border border-white/10 hover:border-white/20 shrink-0"
            >
              <X size={12} />
              Loskoppelen
            </button>
          </div>
        {:else}
          <div class="relative">
            <Search size={15} class="absolute left-3 top-1/2 -translate-y-1/2 text-bone-muted pointer-events-none" />
            <input
              id="appointment-client-lookup"
              type="text"
              bind:value={clientSearchQuery}
              oninput={handleClientSearchInput}
              onkeydown={handleClientSearchKeydown}
              onfocus={() => { if (clientSearchQuery.trim()) showClientDropdown = true; }}
              onblur={() => setTimeout(() => { showClientDropdown = false; }, 150)}
              placeholder="Zoek op naam, e-mail of telefoonnummer..."
              autocomplete="off"
              class="w-full bg-surface-low border border-white/10 pl-9 pr-3 py-2 text-sm font-body text-bone focus:outline-none focus:border-gold-500 placeholder:text-bone-muted/50"
            />
            {#if showClientDropdown}
              <div class="absolute left-0 right-0 top-full z-30 mt-1 bg-surface-base border border-white/15 shadow-xl max-h-60 overflow-y-auto">
                {#if searchingClients}
                  <div class="px-3 py-2.5 text-xs font-body text-bone-muted">Zoeken...</div>
                {:else if clientSearchResults.length === 0}
                  <div class="px-3 py-2.5 text-xs font-body text-bone-muted">
                    Geen bestaande klant gevonden — vul de gegevens hieronder in om automatisch op te slaan.
                  </div>
                {:else}
                  {#each clientSearchResults as client, idx (client.id)}
                    <button
                      type="button"
                      onmousedown={(e) => { e.preventDefault(); applySelectedClient(client); }}
                      class="w-full text-left px-3 py-2.5 border-b border-white/5 last:border-b-0 transition-colors {idx === activeClientIndex ? 'bg-gold-500/15' : 'hover:bg-white/5'}"
                    >
                      <span class="block text-sm font-body text-bone">{client.name}</span>
                      <span class="block text-xs font-body text-bone-muted truncate">
                        {[client.phone, client.email].filter(Boolean).join(' · ') || 'Geen contactgegevens'}
                      </span>
                      {#if client.notes}
                        <span class="block text-[11px] font-body text-gold-500/80 truncate mt-0.5">{client.notes}</span>
                      {/if}
                    </button>
                  {/each}
                {/if}
              </div>
            {/if}
          </div>
        {/if}
      </div>

      <div>
        <label for="appointment-client-name" class="block text-xs font-body text-bone-muted mb-2">Naam Klant *</label>
        <input id="appointment-client-name" type="text" bind:value={clientName} placeholder="Voornaam Achternaam"
          class="w-full bg-surface-low border border-white/5 px-3 py-2 text-sm font-body text-bone focus:outline-none focus:border-gold-500" required />
      </div>

      <div>
        <label for="appointment-client-phone" class="block text-xs font-body text-bone-muted mb-2">Telefoonnummer</label>
        <input id="appointment-client-phone" type="tel" bind:value={clientPhone} placeholder="06 12345678"
          pattern="[0-9\s\-+()]{6,20}"
          title="Voer een geldig telefoonnummer in (bijv. 06 12345678)"
          class="w-full bg-surface-low border border-white/5 px-3 py-2 text-sm font-body text-bone focus:outline-none focus:border-gold-500" />
      </div>

      <div class="md:col-span-2">
        <label for="appointment-client-email" class="block text-xs font-body text-bone-muted mb-2">E-mail (optioneel)</label>
        <input id="appointment-client-email" type="email" bind:value={clientEmail} placeholder="klant@voorbeeld.nl"
          class="w-full bg-surface-low border border-white/5 px-3 py-2 text-sm font-body text-bone focus:outline-none focus:border-gold-500" />
      </div>

      <div class="md:col-span-2">
        <label for="appointment-notes" class="block text-xs font-body text-bone-muted mb-2">Notities</label>
        <textarea id="appointment-notes" bind:value={notes} placeholder="Optionele notities..." rows="3"
          class="w-full bg-surface-low border border-white/5 px-3 py-2 text-sm font-body text-bone focus:outline-none focus:border-gold-500 resize-none"></textarea>
      </div>

      {#if extraServices.length > 0}
        <div class="md:col-span-2">
          <span class="block text-xs font-body text-bone-muted mb-2">Extra's (optioneel)</span>
          <p class="text-xs font-body text-bone-muted/60 mb-3">Meerdere extras tegelijk mogelijk. Worden opgeteld bij de behandeling.</p>
          <div class="grid sm:grid-cols-2 gap-2">
            {#each extraServices as addon}
              <label
                class="flex items-center gap-3 bg-surface-low border border-white/5 px-3 py-2 cursor-pointer hover:border-gold-500/30 transition-colors {selectedAddOnIds.includes(addon.id) ? 'border-gold-500/50 bg-gold-500/5' : ''}"
              >
                <input
                  type="checkbox"
                  checked={selectedAddOnIds.includes(addon.id)}
                  onchange={() => toggleAddOn(addon.id)}
                  class="accent-gold-500 w-4 h-4 shrink-0"
                />
                <span class="flex-1 text-sm font-body text-bone">{addon.name}</span>
                <span class="text-xs font-body text-bone-muted">+€{addon.price} · {addon.duration} min</span>
              </label>
            {/each}
          </div>
          {#if selectedAddOnIds.length > 0}
            <p class="text-xs font-body text-gold-500 mt-3">
              +€{selectedAddOnTotalPrice} · +{selectedAddOnTotalDuration} min
            </p>
          {/if}
        </div>
      {/if}

      <div class="md:col-span-2">
        <button type="submit" disabled={isSubmitting}
          class="px-4 py-2 bg-gold-500 text-surface text-sm font-body hover:bg-gold-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSubmitting ? 'Afspraak aanmaken...' : 'Afspraak Inplannen'}
        </button>
      </div>
    </form>
  </div>
{/if}

<!-- Filters bar -->
<div class="flex flex-col md:flex-row gap-3 mb-6">
  <div class="flex gap-2 flex-wrap">
    {#each ['all', 'confirmed', 'completed', 'cancelled', 'no_show'] as status}
      <button
        onclick={() => filterStatus = status}
        class="px-3 py-1.5 text-xs font-body transition-colors border {filterStatus === status ? 'bg-gold-500 text-surface border-gold-500' : 'bg-surface-base text-bone-muted border-white/10 hover:text-bone'}"
      >
        {status === 'all' ? 'Alle' : statusLabels[status] || status}
      </button>
    {/each}
  </div>

  <div class="flex flex-wrap gap-3 md:ml-auto">
    {#if viewMode === 'calendar' || viewMode === 'person'}
      <button
        type="button"
        aria-pressed={showFreeSlots}
        onclick={() => showFreeSlots = !showFreeSlots}
        class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-body transition-colors border {showFreeSlots ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300' : 'bg-surface-base text-bone-muted border-white/10 hover:text-bone'}"
      >
        <Clock3 size={13} />
        Vrije ruimte
      </button>
    {/if}

    {#if filterStatus === 'all'}
      <button
        type="button"
        aria-pressed={showCancelled}
        onclick={() => showCancelled = !showCancelled}
        class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-body transition-colors border {showCancelled ? 'border-red-400/40 bg-red-500/10 text-red-300' : 'bg-surface-base text-bone-muted border-white/10 hover:text-bone'}"
      >
        {#if showCancelled}
          <Eye size={13} />
          Geannuleerd zichtbaar
        {:else}
          <EyeOff size={13} />
          Toon geannuleerd
        {/if}
      </button>
    {/if}

    <!-- Barber-filter is overbodig in "Per persoon": kolommen zijn al per persoon gesplitst -->
    {#if viewMode !== 'person'}
      <select
        bind:value={filterBarber}
        class="bg-surface-base border border-white/10 px-3 py-1.5 text-xs font-body text-bone focus:outline-none focus:border-gold-500 max-w-full"
      >
        <option value="all">Alle barbers</option>
        {#each data.staff as staffMember}
          <option value={String(staffMember.id)}>{staffMember.displayName}</option>
        {/each}
        {#if currentUserIsBarber && !barberSelectHasMe}
          <option value={String(currentUserId)}>Mijn afspraken</option>
        {/if}
      </select>
    {/if}

    <input
      type="text"
      bind:value={searchQuery}
      placeholder="Zoek..."
      class="bg-surface-base border border-white/10 px-3 py-1.5 text-xs font-body text-bone focus:outline-none focus:border-gold-500 w-full sm:w-48 placeholder:text-bone-muted/50"
    />
  </div>
</div>

<!-- Content -->
{#if viewMode === 'calendar'}
  <WeekCalendar
    appointments={filteredAppointments}
    staff={data.staff}
    timeOff={allTimeOff}
    shopClosures={data.shopClosures}
    openingHours={data.openingHours}
    staffSchedules={data.staffSchedules}
    activeStaffId={calendarActiveStaffId}
    {showFreeSlots}
    onSelect={openDetail}
    onStatusChange={updateStatus}
    onWeekChange={handleWeekChange}
    onSelectFreeSlot={openNewAppointmentAtSlot}
    isLoading={isLoadingCalendar}
  />
{:else if viewMode === 'person'}
  <!-- Per persoon -->
  {#if personColumns.length === 0}
    <div class="bg-surface-base border border-white/5 p-16 text-center">
      <p class="text-bone-muted font-body">Geen medewerkers gevonden</p>
      <p class="text-bone-muted/60 text-sm font-body mt-1">Voeg eerst medewerkers toe</p>
    </div>
  {:else}
    <!-- Periode-navigatie (week/dag), zelfde stijl als de weekkalender -->
    <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
      <div class="flex items-center gap-2">
        <button
          type="button"
          onclick={() => personShift(-1)}
          aria-label="Vorige"
          class="px-3 py-1.5 bg-surface-base border border-white/10 text-bone hover:border-gold-500 transition-colors text-sm font-body"
        >←</button>
        <button
          type="button"
          onclick={personGoToday}
          class="px-3 py-1.5 bg-surface-base border border-white/10 text-bone hover:border-gold-500 transition-colors text-sm font-body"
        >Vandaag</button>
        <button
          type="button"
          onclick={() => personShift(1)}
          aria-label="Volgende"
          class="px-3 py-1.5 bg-surface-base border border-white/10 text-bone hover:border-gold-500 transition-colors text-sm font-body"
        >→</button>
        {#if isLoadingCalendar}
          <span class="text-xs text-bone-muted font-body animate-pulse">Laden...</span>
        {/if}
      </div>
      <div class="flex items-center gap-3">
        <span class="font-display text-subheading text-bone capitalize">{personRangeLabel}</span>
        <div class="flex bg-surface-base border border-white/10 overflow-hidden">
          <button
            type="button"
            onclick={() => setPersonMode('week')}
            aria-pressed={personMode === 'week'}
            class="px-3 py-1.5 text-xs font-body transition-colors {personMode === 'week' ? 'bg-gold-500 text-surface' : 'text-bone-muted hover:text-bone'}"
          >Week</button>
          <button
            type="button"
            onclick={() => setPersonMode('day')}
            aria-pressed={personMode === 'day'}
            class="px-3 py-1.5 text-xs font-body transition-colors {personMode === 'day' ? 'bg-gold-500 text-surface' : 'text-bone-muted hover:text-bone'}"
          >Dag</button>
        </div>
      </div>
    </div>

    {#snippet personDayBanners(fullDayShopClosures: any[], fullDayTimeOff: any[])}
      {#each fullDayShopClosures as closure (closure.id)}
        <div class="mb-2 border border-red-400/25 bg-red-500/10 p-3">
          <div class="flex items-center gap-2 font-body text-xs text-red-300"><CalendarOff size={14} /> Zaak gesloten</div>
          {#if closure.reason}<div class="mt-0.5 truncate font-body text-xs text-bone-muted">{closure.reason}</div>{/if}
        </div>
      {/each}
      {#each fullDayTimeOff as entry (entry.id)}
        <div class="mb-2 border border-amber-400/20 bg-amber-400/10 p-3">
          <div class="flex items-center gap-2 font-body text-xs text-amber-300"><CalendarOff size={14} /> Afwezig</div>
          <div class="mt-1 font-body text-xs text-bone">{formatTimeOffPeriod(entry)}</div>
          {#if entry.reason}<div class="mt-0.5 truncate font-body text-xs text-bone-muted">{entry.reason}</div>{/if}
        </div>
      {/each}
    {/snippet}

    {#snippet personTimelineItems(items: TimelineItem<any>[], targetDate: string, targetStaffId: number | null)}
      <div class="space-y-2">
        {#each items as item}
          {#if item.type === 'appointment'}
            {@const appt = item.appointment}
            <button
              type="button"
              onclick={() => openDetail(appt)}
              class="w-full text-left bg-surface-base border border-white/5 hover:border-gold-500/20 p-3 transition-colors"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="font-display text-sm text-gold-500 tabular-nums">{minutesToTime(item.startMinutes)} – {minutesToTime(item.endMinutes)}</span>
                <span class="px-1.5 py-0.5 text-[10px] font-body border shrink-0 {statusBadgeBg[appt.status] || 'bg-surface-low border-white/10'} {statusColors[appt.status] || 'text-bone-muted'}">{statusLabels[appt.status] || appt.status}</span>
              </div>
              <span class="block mt-1 font-body text-sm text-bone truncate">{appt.clientName}</span>
              <span class="block font-body text-xs text-bone-muted truncate">{appt.serviceName}</span>
            </button>
          {:else if item.type === 'shop_closure'}
            <div class="border border-red-400/25 bg-red-500/10 p-3">
              <div class="flex items-center gap-2 font-body text-xs text-red-300"><CalendarOff size={14} /> Gesloten · {item.closure.startTime?.slice(0, 5)} - {item.closure.endTime?.slice(0, 5)}</div>
              {#if item.closure.reason}<div class="mt-0.5 truncate font-body text-xs text-bone-muted">{item.closure.reason}</div>{/if}
            </div>
          {:else if item.type === 'time_off'}
            <div class="border border-amber-400/20 bg-amber-400/10 p-3">
              <div class="flex items-center gap-2 font-body text-xs text-amber-300"><CalendarOff size={14} /> Afwezig · {item.entry.startTime?.slice(0, 5)} - {item.entry.endTime?.slice(0, 5)}</div>
              {#if item.entry.reason}<div class="mt-0.5 truncate font-body text-xs text-bone-muted">{item.entry.reason}</div>{/if}
            </div>
          {:else}
            <button
              type="button"
              onclick={() => openNewAppointmentAtSlot({ date: targetDate, startTime: item.startTime, staffId: targetStaffId })}
              class="w-full text-left px-3 py-1.5 border border-dashed border-emerald-400/25 bg-emerald-500/[0.04] hover:border-emerald-400/50 hover:bg-emerald-500/10 transition-colors flex items-center justify-between gap-2"
            >
              <span class="font-body text-xs text-emerald-300/90 tabular-nums">{item.startTime}–{item.endTime}</span>
              <span class="font-body text-[11px] text-emerald-300/60">{formatDurationDutch(item.durationMinutes)} vrij</span>
            </button>
          {/if}
        {/each}
      </div>
    {/snippet}

    <!-- Mobile: medewerker-selector + één kolom -->
    <div class="md:hidden">
      {#if personColumns.length > 1}
        <select
          bind:value={selectedPersonIndex}
          class="w-full bg-surface-base border border-white/10 px-3 py-2 text-sm font-body text-bone focus:outline-none focus:border-gold-500 mb-4"
        >
          {#each personColumns as col, i}
            <option value={i}>{col.name} ({col.appointments.length})</option>
          {/each}
        </select>
      {/if}

      {#if mobileColumn}
        <div class="bg-surface-low border border-white/5 p-4">
          <div class="flex items-center justify-between gap-3 mb-4">
            <span class="font-display text-subheading text-bone truncate">{mobileColumn.name}</span>
            <span class="px-2 py-0.5 bg-surface-base border border-white/10 text-xs font-body text-bone-muted shrink-0">{mobileColumn.appointments.length}</span>
          </div>
          {#if mobileColumn.dayTimeline}
            {@render personDayBanners(mobileColumn.dayTimeline.fullDayShopClosures, mobileColumn.dayTimeline.fullDayTimeOff)}
            {#if mobileColumn.dayTimeline.fullDayShopClosures.length === 0 && mobileColumn.dayTimeline.fullDayTimeOff.length === 0 && mobileColumn.dayTimeline.items.length === 0}
              <div class="border border-dashed border-white/10 p-8 text-center">
                <p class="text-bone-muted/60 text-sm font-body">Geen afspraken</p>
              </div>
            {:else}
              {@render personTimelineItems(mobileColumn.dayTimeline.items, personAnchor, mobileColumn.id)}
            {/if}
          {:else if mobileColumn.weekDays}
            {#if mobileColumn.weekDays.length === 0}
              <div class="border border-dashed border-white/10 p-8 text-center">
                <p class="text-bone-muted/60 text-sm font-body">Geen afspraken of werktijden</p>
              </div>
            {:else}
              <div class="space-y-4">
                {#each mobileColumn.weekDays as day (day.dateKey)}
                  <div>
                    <div class="flex items-center gap-2 mb-2">
                      <span class="font-body text-[11px] uppercase tracking-wider text-bone-muted capitalize shrink-0">{day.label}</span>
                      <div class="flex-1 h-px bg-white/5"></div>
                    </div>
                    {@render personDayBanners(day.fullDayShopClosures, day.fullDayTimeOff)}
                    {#if day.items.length > 0}
                      {@render personTimelineItems(day.items, day.dateKey, mobileColumn.id)}
                    {/if}
                  </div>
                {/each}
              </div>
            {/if}
          {:else}
            {#each mobileColumn.timeOff as entry (entry.id)}
              <div class="mb-2 border border-amber-400/20 bg-amber-400/10 p-3">
                <div class="flex items-center gap-2 font-body text-xs text-amber-300"><CalendarOff size={14} /> Afwezig</div>
                <div class="mt-1 font-body text-xs text-bone">{formatTimeOffPeriod(entry)}</div>
                {#if entry.reason}<div class="mt-0.5 truncate font-body text-xs text-bone-muted">{entry.reason}</div>{/if}
              </div>
            {/each}
            {#if mobileColumn.appointments.length === 0}
              <div class="border border-dashed border-white/10 p-8 text-center">
                <p class="text-bone-muted/60 text-sm font-body">Geen afspraken</p>
              </div>
            {:else}
              <div class="space-y-2">
                {#each mobileColumn.appointments as appt (appt.id)}
                  <button
                    type="button"
                    onclick={() => openDetail(appt)}
                    class="w-full text-left bg-surface-base border border-white/5 hover:border-gold-500/20 p-3 transition-colors"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-display text-sm text-gold-500 tabular-nums">{appt.timeSlot.slice(0, 5)}</span>
                      <span class="px-1.5 py-0.5 text-[10px] font-body border shrink-0 {statusBadgeBg[appt.status] || 'bg-surface-low border-white/10'} {statusColors[appt.status] || 'text-bone-muted'}">{statusLabels[appt.status] || appt.status}</span>
                    </div>
                    <span class="block mt-1 font-body text-sm text-bone truncate">{appt.clientName}</span>
                    <span class="block font-body text-xs text-bone-muted truncate">{appt.serviceName} · {formatDate(appt.date)}</span>
                  </button>
                {/each}
              </div>
            {/if}
          {/if}
        </div>
      {/if}
    </div>

    <!-- Tablet/desktop: alle kolommen naast elkaar, scroll binnen de view -->
    <div class="hidden md:block">
      <div class="overflow-x-auto pb-2">
        <div class="flex gap-4 min-w-max">
          {#each personColumns as col (col.id ?? 'unassigned')}
            <div class="w-64 shrink-0">
              <div class="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-white/5">
                <span class="font-display text-sm text-bone truncate">{col.name}</span>
                <span class="px-2 py-0.5 bg-surface-base border border-white/10 text-xs font-body text-bone-muted shrink-0">{col.appointments.length}</span>
              </div>

              {#if col.dayTimeline}
                {@render personDayBanners(col.dayTimeline.fullDayShopClosures, col.dayTimeline.fullDayTimeOff)}
                {#if col.dayTimeline.fullDayShopClosures.length === 0 && col.dayTimeline.fullDayTimeOff.length === 0 && col.dayTimeline.items.length === 0}
                  <div class="border border-dashed border-white/10 p-8 text-center">
                    <p class="text-bone-muted/60 text-sm font-body">Geen afspraken</p>
                  </div>
                {:else}
                  {@render personTimelineItems(col.dayTimeline.items, personAnchor, col.id)}
                {/if}
              {:else if col.weekDays}
                {#if col.weekDays.length === 0}
                  <div class="border border-dashed border-white/10 p-8 text-center">
                    <p class="text-bone-muted/60 text-sm font-body">Geen afspraken of werktijden</p>
                  </div>
                {:else}
                  <div class="space-y-4">
                    {#each col.weekDays as day (day.dateKey)}
                      <div>
                        <div class="flex items-center gap-2 mb-2">
                          <span class="font-body text-[11px] uppercase tracking-wider text-bone-muted capitalize shrink-0">{day.label}</span>
                          <div class="flex-1 h-px bg-white/5"></div>
                        </div>
                        {@render personDayBanners(day.fullDayShopClosures, day.fullDayTimeOff)}
                        {#if day.items.length > 0}
                          {@render personTimelineItems(day.items, day.dateKey, col.id)}
                        {/if}
                      </div>
                    {/each}
                  </div>
                {/if}
              {:else}
                {#each col.timeOff as entry (entry.id)}
                  <div class="mb-2 border border-amber-400/20 bg-amber-400/10 p-3">
                    <div class="flex items-center gap-2 font-body text-xs text-amber-300"><CalendarOff size={14} /> Afwezig</div>
                    <div class="mt-1 font-body text-xs text-bone">{formatTimeOffPeriod(entry)}</div>
                    {#if entry.reason}<div class="mt-0.5 truncate font-body text-xs text-bone-muted">{entry.reason}</div>{/if}
                  </div>
                {/each}

                {#if col.appointments.length === 0}
                  <div class="border border-dashed border-white/10 p-8 text-center">
                    <p class="text-bone-muted/60 text-sm font-body">Geen afspraken</p>
                  </div>
                {:else}
                  <div class="space-y-2">
                    {#each col.appointments as appt (appt.id)}
                      <button
                        type="button"
                        onclick={() => openDetail(appt)}
                        class="w-full text-left bg-surface-base border border-white/5 hover:border-gold-500/20 p-3 transition-colors"
                      >
                        <div class="flex items-center justify-between gap-2">
                          <span class="font-display text-sm text-gold-500 tabular-nums">{appt.timeSlot.slice(0, 5)}</span>
                          <span class="px-1.5 py-0.5 text-[10px] font-body border shrink-0 {statusBadgeBg[appt.status] || 'bg-surface-low border-white/10'} {statusColors[appt.status] || 'text-bone-muted'}">{statusLabels[appt.status] || appt.status}</span>
                        </div>
                        <span class="block mt-1 font-body text-sm text-bone truncate">{appt.clientName}</span>
                        <span class="block font-body text-xs text-bone-muted truncate">{appt.serviceName} · {formatDate(appt.date)}</span>
                      </button>
                    {/each}
                  </div>
                {/if}
              {/if}
            </div>
          {/each}
        </div>
      </div>
    </div>
  {/if}
{:else}
  <!-- Card List View -->
  <div class="bg-surface-base border border-white/5 p-4 mb-4 space-y-3">
    <div class="flex flex-wrap gap-2">
      {#each listPresetLabels as preset}
        <button
          type="button"
          onclick={() => applyListPreset(preset.key)}
          class="px-3 py-1.5 text-xs font-body transition-colors border {listPreset === preset.key ? 'bg-gold-500 text-surface border-gold-500' : 'bg-surface-low text-bone-muted border-white/10 hover:text-bone'}"
        >
          {preset.label}
        </button>
      {/each}
    </div>

    <div class="flex flex-wrap items-end gap-3">
      <label class="block">
        <span class="mb-1 block font-body text-[11px] text-bone-muted">Van</span>
        <input
          type="date"
          bind:value={listStartDate}
          onchange={handleCustomDateChange}
          class="bg-surface-low border border-white/10 px-3 py-1.5 text-xs font-body text-bone focus:outline-none focus:border-gold-500"
        />
      </label>
      <label class="block">
        <span class="mb-1 block font-body text-[11px] text-bone-muted">Tot</span>
        <input
          type="date"
          bind:value={listEndDate}
          min={listStartDate || undefined}
          onchange={handleCustomDateChange}
          class="bg-surface-low border border-white/10 px-3 py-1.5 text-xs font-body text-bone focus:outline-none focus:border-gold-500"
        />
      </label>

      <button
        type="button"
        onclick={() => listSort = listSort === 'asc' ? 'desc' : 'asc'}
        class="inline-flex items-center gap-1.5 bg-surface-low border border-white/10 px-3 py-1.5 text-xs font-body text-bone-muted hover:text-bone transition-colors md:ml-auto"
      >
        <ArrowUpDown size={13} />
        {listSort === 'asc' ? 'Eerstvolgende eerst' : 'Nieuwste eerst'}
      </button>

      {#if isLoadingCalendar}
        <span class="text-xs text-bone-muted font-body animate-pulse">Laden...</span>
      {/if}
    </div>
  </div>

  <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-5">
    <div class="bg-surface-base border border-white/5 px-3 py-2.5">
      <span class="block font-body text-[11px] text-bone-muted">In selectie</span>
      <span class="mt-0.5 block font-display text-lg text-bone tabular-nums">{listStats.visible}</span>
    </div>
    <div class="bg-surface-base border border-white/5 px-3 py-2.5">
      <span class="block font-body text-[11px] text-bone-muted">Bevestigd</span>
      <span class="mt-0.5 block font-display text-lg text-gold-500 tabular-nums">{listStats.confirmed}</span>
    </div>
    <div class="bg-surface-base border border-white/5 px-3 py-2.5">
      <span class="block font-body text-[11px] text-bone-muted">Afgerond</span>
      <span class="mt-0.5 block font-display text-lg text-green-400 tabular-nums">{listStats.completed}</span>
    </div>
    <div class="bg-surface-base border border-white/5 px-3 py-2.5">
      <span class="block font-body text-[11px] text-bone-muted">Geannuleerd / No-show</span>
      <span class="mt-0.5 block font-display text-lg text-red-400 tabular-nums">{listStats.cancelledOrNoShow}</span>
    </div>
  </div>

  {#if listAppointments.length === 0}
    <div class="bg-surface-base border border-white/5 p-16 text-center">
      <div class="w-16 h-16 mx-auto mb-4 rounded-full bg-surface-low flex items-center justify-center">
        <svg class="w-7 h-7 text-bone-muted/30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      </div>
      <p class="text-bone-muted font-body">Geen afspraken gevonden</p>
      <p class="text-bone-muted/60 text-sm font-body mt-1">Pas je filters aan of maak een nieuwe afspraak</p>
    </div>
  {:else}
    <div class="space-y-4">
      {#each groupedAppointments as [groupLabel, groupAppts]}
        <div>
          <!-- Day header -->
          <div class="flex items-center gap-3 mb-3">
            <span class="font-display text-subheading text-bone">{groupLabel}</span>
            <span class="px-2 py-0.5 bg-surface-base border border-white/10 text-xs font-body text-bone-muted">{groupAppts.length}</span>
            <div class="flex-1 h-px bg-white/5"></div>
          </div>

          <!-- Cards -->
          <div class="grid gap-2">
            {#each groupAppts as appt (appt.id)}
              <div
                class="group bg-surface-base border border-white/5 hover:border-gold-500/20 p-4 flex flex-col md:flex-row md:items-center gap-4 transition-all cursor-pointer"
                role="button"
                tabindex="0"
                onclick={() => openDetail(appt)}
                onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && openDetail(appt)}
              >
                <!-- Time column -->
                <div class="flex items-center gap-3 md:w-28 shrink-0">
                  <div class="w-10 h-10 bg-surface-low border border-white/5 flex items-center justify-center">
                    <span class="font-display text-sm text-gold-500">{appt.timeSlot.split(':')[0]}</span>
                  </div>
                  <div class="md:hidden">
                    <span class="font-body text-sm text-bone">{appt.timeSlot}</span>
                  </div>
                  <div class="hidden md:block">
                    <span class="font-body text-sm text-bone">{appt.timeSlot}</span>
                  </div>
                </div>

                <!-- Main info -->
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-2 mb-1">
                    <span class="font-body text-bone truncate">{appt.clientName}</span>
                    {#if appt.status === 'confirmed'}
                      <span class="w-1.5 h-1.5 rounded-full bg-gold-500"></span>
                    {:else if appt.status === 'completed'}
                      <span class="w-1.5 h-1.5 rounded-full bg-green-500"></span>
                    {:else if appt.status === 'cancelled'}
                      <span class="w-1.5 h-1.5 rounded-full bg-red-400"></span>
                    {/if}
                  </div>
                  <div class="flex items-center gap-3 text-xs font-body text-bone-muted flex-wrap">
                    <span class="flex items-center gap-1">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M14.121 14.121L19 19m-7-7l7-7m-7 7l-2.879 2.879M12 12L9.121 9.121m0 5.758a3 3 0 10-4.243 4.243 3 3 0 004.243-4.243zm0-5.758a3 3 0 10-4.243-4.243 3 3 0 004.243 4.243z" />
                      </svg>
                      {appt.serviceName}
                    </span>
                    {#if appt.barberName}
                      <span class="flex items-center gap-1">
                        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                        </svg>
                        {appt.barberName}
                      </span>
                    {/if}
                    {#if appt.clientPhone}
                      <span class="hidden sm:flex items-center gap-1">
                        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                        </svg>
                        {appt.clientPhone}
                      </span>
                    {/if}
                  </div>
                </div>

                <!-- Status + actions -->
                <div class="flex items-center gap-3 shrink-0">
                  <span class="px-2 py-1 text-xs font-body border {statusBadgeBg[appt.status] || 'bg-surface-low border-white/10'} {statusColors[appt.status] || 'text-bone-muted'}">
                    {statusLabels[appt.status] || appt.status}
                  </span>

                  <!-- Quick actions -->
                  {#if appt.status === 'confirmed'}
                    <div class="flex gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                      <button
                        aria-label="Markeer als afgerond"
                        onclick={(e) => { e.stopPropagation(); updateStatus(appt.id, 'completed'); }}
                        onmouseenter={(e) => showTooltip(e, 'Markeer als afgerond')}
                        onmouseleave={hideTooltip}
                        class="w-8 h-8 flex items-center justify-center bg-green-500/10 border border-green-500/20 text-green-500 hover:bg-green-500 hover:text-surface transition-colors"
                      >
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                        </svg>
                      </button>
                      <button
                        aria-label="Niet verschenen"
                        onclick={(e) => { e.stopPropagation(); updateStatus(appt.id, 'no_show'); }}
                        onmouseenter={(e) => showTooltip(e, 'Niet verschenen')}
                        onmouseleave={hideTooltip}
                        class="w-8 h-8 flex items-center justify-center bg-bone-muted/10 border border-bone-muted/20 text-bone-muted hover:bg-bone-muted/20 transition-colors"
                      >
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 13h3v3h-3zm0-8h3v3h-3zm-6 0h3v3H7zm0 5h3v3H7zm0 5h3v3H7zm6 0h3v3h-3z" />
                        </svg>
                      </button>
                      <button
                        aria-label="Annuleer afspraak"
                        onclick={(e) => { e.stopPropagation(); updateStatus(appt.id, 'cancelled'); }}
                        onmouseenter={(e) => showTooltip(e, 'Annuleer afspraak')}
                        onmouseleave={hideTooltip}
                        class="w-8 h-8 flex items-center justify-center bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500 hover:text-surface transition-colors"
                      >
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/each}
    </div>

    {#if listPreset === 'all'}
      <!-- Infinite scroll sentinel -->
      <div bind:this={loadMoreRef} class="h-12 flex items-center justify-center">
        {#if isLoadingMore}
          <span class="text-bone-muted text-sm font-body animate-pulse">Meer afspraken laden...</span>
        {:else if hasMore}
          <span class="text-bone-muted/40 text-xs font-body">Scroll voor meer</span>
        {/if}
      </div>
    {/if}
  {/if}
{/if}

<!-- Detail modal -->
{#if showDetailModal && selectedAppointment}
  <div class="fixed inset-0 z-[1000] flex items-center justify-center bg-surface/80 backdrop-blur-sm p-4">
    <div class="bg-surface-base border border-white/10 p-5 sm:p-8 max-w-md w-full">
      <div class="flex justify-between items-start mb-6">
        <h2 class="font-display text-subheading text-bone">{editingAppointment ? 'Afspraak bewerken' : 'Afspraak details'}</h2>
        <button onclick={closeDetail} aria-label="Sluiten" onmouseenter={(e) => showTooltip(e, 'Sluiten')} onmouseleave={hideTooltip} class="text-bone-muted hover:text-bone"><X size={20} /></button>
      </div>

      {#if editingAppointment}
        <form class="space-y-4" onsubmit={(event) => { event.preventDefault(); saveAppointmentEdit(); }}>
          <label class="block">
            <span class="mb-2 block font-body text-xs text-bone-muted">Behandeling</span>
            <select bind:value={editServiceId} onchange={fetchEditAvailability} required class="w-full border border-white/10 bg-surface-low px-3 py-2.5 font-body text-sm text-bone focus:border-gold-500 focus:outline-none">
              {#each treatmentServices as service}
                <option value={service.id}>{service.name} ({service.duration} min)</option>
              {/each}
            </select>
          </label>
          <label class="block">
            <span class="mb-2 block font-body text-xs text-bone-muted">Barber</span>
            <select bind:value={editStaffId} onchange={fetchEditAvailability} required class="w-full border border-white/10 bg-surface-low px-3 py-2.5 font-body text-sm text-bone focus:border-gold-500 focus:outline-none">
              <option value={null} disabled>Selecteer een barber</option>
              {#each data.staff as member}
                <option value={member.id}>{member.displayName}</option>
              {/each}
            </select>
          </label>
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block">
              <span class="mb-2 block font-body text-xs text-bone-muted">Datum</span>
              <input type="date" bind:value={editDate} onchange={fetchEditAvailability} required class="w-full min-w-0 border border-white/10 bg-surface-low px-3 py-2.5 font-body text-sm text-bone focus:border-gold-500 focus:outline-none" />
            </label>
            <label class="block">
              <span class="mb-2 block font-body text-xs text-bone-muted">Tijdstip</span>
              <select bind:value={editTime} disabled={loadingEditSlots || editSlots.length === 0} required class="w-full border border-white/10 bg-surface-low px-3 py-2.5 font-body text-sm text-bone focus:border-gold-500 focus:outline-none disabled:opacity-50">
                <option value="">{loadingEditSlots ? 'Laden...' : editSlots.length === 0 ? 'Geen tijden beschikbaar' : 'Selecteer een tijd'}</option>
                {#each editSlots.filter((slot) => slot.available) as slot}
                  <option value={slot.time}>{slot.time}</option>
                {/each}
              </select>
            </label>
          </div>

          {#if editError}
            <div class="flex items-start gap-2 border border-red-500/25 bg-red-500/10 p-3 font-body text-xs text-red-300"><AlertTriangle size={15} class="mt-0.5 shrink-0" /> {editError}</div>
          {/if}

          <div class="flex flex-wrap justify-end gap-3 border-t border-white/10 pt-5">
            <button type="button" onclick={() => editingAppointment = false} class="px-4 py-2.5 font-body text-sm text-bone-muted hover:text-bone">Annuleren</button>
            <button type="submit" disabled={savingEdit || !editTime} class="bg-gold-500 px-4 py-2.5 font-body text-sm text-surface hover:bg-gold-400 disabled:opacity-50">{savingEdit ? 'Opslaan...' : 'Wijzigingen opslaan'}</button>
          </div>
        </form>
      {:else}
      <div class="space-y-4">
        <div class="flex justify-between gap-4">
          <span class="font-body text-label text-bone-muted">Status</span>
          <span class="inline-block px-2 py-0.5 text-xs font-body border {statusBadgeBg[selectedAppointment.status] || 'bg-surface-low border-white/10'} {statusColors[selectedAppointment.status] || 'text-bone-muted'}">
            {statusLabels[selectedAppointment.status] || selectedAppointment.status}
          </span>
        </div>
        <div class="flex justify-between gap-4">
          <span class="font-body text-label text-bone-muted">Datum</span>
          <span class="font-body text-bone text-right break-words">{formatDate(selectedAppointment.date)} {selectedAppointment.timeSlot}</span>
        </div>
        <div class="flex justify-between gap-4">
          <span class="font-body text-label text-bone-muted">Klant</span>
          <span class="font-body text-bone text-right break-words">{selectedAppointment.clientName}</span>
        </div>
        {#if selectedAppointment.clientEmail}
          <div class="flex justify-between gap-4">
            <span class="font-body text-label text-bone-muted">E-mail</span>
            <span class="font-body text-bone text-right break-all min-w-0">{selectedAppointment.clientEmail}</span>
          </div>
        {/if}
        {#if selectedAppointment.clientPhone}
          <div class="flex justify-between gap-4">
            <span class="font-body text-label text-bone-muted">Telefoon</span>
            <span class="font-body text-bone text-right">{selectedAppointment.clientPhone}</span>
          </div>
        {/if}
        <div class="flex justify-between gap-4">
          <span class="font-body text-label text-bone-muted">Service</span>
          <span class="font-body text-bone text-right break-words">{selectedAppointment.serviceName}</span>
        </div>
        <div class="flex justify-between gap-4">
          <span class="font-body text-label text-bone-muted">Barber</span>
          <span class="font-body text-bone text-right break-words">{selectedAppointment.barberName || 'Geen voorkeur'}</span>
        </div>
        {#if selectedAppointment.clientNotes}
          <div class="border border-gold-500/20 bg-surface-low p-3">
            <span class="block text-[11px] font-body uppercase tracking-wider text-gold-500 mb-1">Klantnotities</span>
            <p class="text-xs font-body text-bone whitespace-pre-wrap">{selectedAppointment.clientNotes}</p>
          </div>
        {/if}
      </div>

      {#if selectedAppointment.clientId}
        <a
          href="/admin/clients?clientId={selectedAppointment.clientId}"
          class="mt-4 inline-flex w-full items-center justify-center gap-2 border border-white/10 bg-surface-low px-4 py-2 font-body text-xs text-bone hover:border-gold-500/40 transition-colors"
        >
          <UserRound size={14} /> Klantprofiel bekijken
        </a>
      {/if}

      {#if canEditAppointments}
        <button onclick={startEditingAppointment} class="mt-6 inline-flex w-full items-center justify-center gap-2 border border-gold-500/30 bg-gold-500/10 px-4 py-2.5 font-body text-sm text-gold-500 hover:bg-gold-500 hover:text-surface"><Pencil size={15} /> Afspraak bewerken</button>
      {/if}

      {#if selectedAppointment.status === 'confirmed'}
        <div class="flex flex-wrap gap-2 mt-8 pt-6 border-t border-white/10">
          <button onclick={() => { updateStatus(selectedAppointment.id, 'completed'); closeDetail(); }} class="flex-1 px-3 py-2 bg-green-500/10 border border-green-500/20 text-green-500 text-xs font-body hover:bg-green-500/20 transition-colors">Afgerond</button>
          <button onclick={() => { updateStatus(selectedAppointment.id, 'cancelled'); closeDetail(); }} class="flex-1 px-3 py-2 bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-body hover:bg-red-500/20 transition-colors">Annuleren</button>
          <button onclick={() => { updateStatus(selectedAppointment.id, 'no_show'); closeDetail(); }} class="flex-1 px-3 py-2 bg-bone-muted/10 border border-bone-muted/20 text-bone-muted text-xs font-body hover:bg-bone-muted/20 transition-colors">Niet Verschenen</button>
        </div>
      {/if}
      {/if}
    </div>
  </div>
{/if}

<!-- Custom Tooltip -->
{#if tooltipVisible}
  <div
    class="fixed px-3 py-1.5 bg-surface-base text-bone text-xs font-body whitespace-nowrap z-[100] pointer-events-none border border-white/10 shadow-xl"
    style="left: {tooltipPosition.x}px; top: {tooltipPosition.y}px; transform: translate(-50%, -100%);"
  >
    {tooltipText}
  </div>
{/if}
