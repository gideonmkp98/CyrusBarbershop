<script lang="ts">
  import SocialIcon from './SocialIcon.svelte';

  type OpeningHour = {
    id: number;
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isActive: boolean;
  };

  type HoursDisplayGroup = {
    label: string;
    text: string;
  };

  type ShopClosure = {
    id: number;
    startDate: string;
    endDate: string;
    startTime: string | null;
    endTime: string | null;
    reason: string | null;
  };

  let {
    onNewsletterSubmit,
    openingHours: initialOpeningHours = undefined,
    closures: initialClosures = undefined
  }: {
    onNewsletterSubmit: (e: Event) => void;
    openingHours?: OpeningHour[];
    closures?: ShopClosure[];
  } = $props();

  let fetchedHours = $state<OpeningHour[] | null>(null);
  let fetchedClosures = $state<ShopClosure[] | null>(null);
  let loaded = $state(false);

  const openingHours = $derived(fetchedHours ?? initialOpeningHours ?? []);
  const closures = $derived(fetchedClosures ?? initialClosures ?? []);

  // Fetch opening hours on mount only if not already supplied via SSR
  $effect(() => {
    if (initialOpeningHours !== undefined && initialClosures !== undefined) return;
    async function fetchHours() {
      if (loaded) return;
      try {
        const res = await fetch('/api/opening-hours');
        if (res.ok) {
          const data = await res.json();
          fetchedHours = data.hours || [];
          fetchedClosures = data.closures || [];
          loaded = true;
        }
      } catch (e) {
        console.error('Failed to fetch opening hours:', e);
        loaded = true;
      }
    }
    fetchHours();
  });

  function formatClosureShort(c: ShopClosure): string {
    const fmt = (value: string) =>
      new Date(`${value}T00:00:00`).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
    const when = c.startDate === c.endDate ? fmt(c.startDate) : `${fmt(c.startDate)} – ${fmt(c.endDate)}`;
    return c.startTime && c.endTime
      ? `${when}: Gesloten ${c.startTime.slice(0, 5)}–${c.endTime.slice(0, 5)}`
      : `${when}: Gesloten`;
  }

  function formatHours(hours: OpeningHour[]): HoursDisplayGroup[] {
    const dayLabels = ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo'];

    const formatTime = (time: string) => {
      if (!time) return '';
      return time.split(':').slice(0, 2).join(':');
    };

    const formatDay = (dayOfWeek: number) => {
      const day = hours.find((h) => h.dayOfWeek === dayOfWeek && h.isActive);
      if (!day) return 'Gesloten';
      return `${formatTime(day.openTime)} – ${formatTime(day.closeTime)} uur`;
    };

    const dayEntries = dayLabels.map((label, index) => ({
      label,
      text: formatDay(index + 1)
    }));

    const groups: HoursDisplayGroup[] = [];

    for (const day of dayEntries) {
      const last = groups[groups.length - 1];
      if (last && last.text === day.text) {
        const startLabel = last.label.split(' – ')[0];
        last.label = `${startLabel} – ${day.label}`;
      } else {
        groups.push({ ...day });
      }
    }

    return groups;
  }

  let displayHours = $derived(formatHours(openingHours));
</script>

<footer class="bg-black border-t border-gold-500/10">
  <div class="max-w-[1200px] mx-auto px-6 md:px-8 py-16 md:py-20">
    <div class="flex flex-col md:flex-row justify-between items-start gap-12">
      <div class="space-y-4">
        <div class="flex items-center gap-3">
          <picture>
            <source type="image/webp" srcset="/images/logo-192.webp" />
            <img src="/images/logo.jpeg" alt="Cyrus Barbershop" width="32" height="32" class="w-8 h-8 object-contain rounded-full" loading="lazy" decoding="async" />
          </picture>
          <span class="font-display text-lg tracking-[0.1em] text-gold-500">CYRUS BARBERSHOP</span>
        </div>
        <div class="font-body text-xs text-bone-muted space-y-1 leading-relaxed">
          <p>
            <a href="https://www.google.com/maps/search/?api=1&query=Cyrus+Barbershop+Kennedylaan+9e+2324+ER+Leiden" target="_blank" rel="noopener noreferrer" class="hover:text-bone transition-colors">
              Kennedylaan 9e, 2324 ER Leiden
            </a>
          </p>
          <p>
            <a href="tel:+31629231030" class="hover:text-bone transition-colors">06 29 23 10 30</a>
            <span class="mx-1.5 text-bone-muted/40">·</span>
            <a href="tel:+31712400707" class="hover:text-bone transition-colors">071 240 07 07</a>
          </p>
          <p>
            <a href="mailto:info@cyrusbarbershop.nl" class="hover:text-bone transition-colors">info@cyrusbarbershop.nl</a>
          </p>
        </div>
        <p class="font-display text-caption text-bone-muted pt-1">
          &copy; {new Date().getFullYear()} CYRUS BARBERSHOP.
        </p>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-8 md:gap-x-12 gap-y-8 w-full md:w-auto">
        <div class="flex flex-col gap-3">
          <span class="font-body text-label text-gold-500">OPENINGSTIJDEN</span>
          {#each displayHours as group}
            <a href="/contact" class="font-display text-xs tracking-[0.14em] uppercase py-0.5 text-bone-muted hover:text-bone transition-colors">{group.label}: {group.text}</a>
          {/each}
          {#each closures.slice(0, 2) as closure (closure.id)}
            <a href="/contact" class="font-display text-xs tracking-[0.14em] uppercase py-0.5 text-gold-500/80 hover:text-gold-400 transition-colors">{formatClosureShort(closure)}</a>
          {/each}
        </div>
        <div class="flex flex-col gap-3">
          <span class="font-body text-label text-gold-500">CONTACT</span>
          <a href="/contact" class="font-display text-xs tracking-[0.14em] uppercase py-0.5 text-bone-muted hover:text-bone transition-colors">Locatie</a>
          <a href="/booking" class="font-display text-xs tracking-[0.14em] uppercase py-0.5 text-bone-muted hover:text-bone transition-colors">Maak een afspraak</a>
          <a href="/voorwaarden" class="font-display text-xs tracking-[0.14em] uppercase py-0.5 text-bone-muted hover:text-bone transition-colors">Voorwaarden</a>
          <a href="/privacy" class="font-display text-xs tracking-[0.14em] uppercase py-0.5 text-bone-muted hover:text-bone transition-colors">Privacyverklaring</a>
        </div>
        <div class="flex flex-col gap-3">
          <span class="font-body text-label text-gold-500">SOCIALS</span>
          <div class="flex items-center gap-4 mt-1">
            <a href="https://www.instagram.com/cyrusbarbershop/" target="_blank" rel="noopener noreferrer" aria-label="Instagram" class="p-2 -ml-2 inline-flex text-bone-muted hover:text-gold-500 transition-colors">
              <SocialIcon name="instagram" size={20} />
            </a>
          </div>
        </div>
      </div>

      <!-- <div class="flex flex-col gap-3">
        <span class="font-body text-label text-bone-muted/40">BLIJF SCHERP</span>
        <form class="flex items-center gap-2 border-b border-white/15 pb-2" onsubmit={onNewsletterSubmit}>
          <input type="email" placeholder="JE E-MAIL" class="bg-transparent border-none focus:ring-0 text-xs font-body text-label text-bone w-36 outline-none placeholder:text-bone-muted/30"/>
          <button type="submit" class="text-gold-500 hover:text-gold-300 transition-colors">&rarr;</button>
        </form>
      </div> -->
    </div>

    <div class="mt-12 border-t border-white/5 pt-6 text-center md:text-left">
      <p class="font-display text-[0.65rem] uppercase tracking-[0.18em] text-bone-muted/40">
        Website ontwikkeld door
        <a href="https://studionz.nl/" target="_blank" rel="noopener noreferrer" class="text-bone-muted/60 hover:text-gold-500 transition-colors">
          Studio NZ
        </a>
      </p>
    </div>
  </div>
</footer>
