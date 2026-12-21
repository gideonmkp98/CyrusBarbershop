<script lang="ts">
  import { reveal } from '$lib/actions/reveal';
  import { Phone, Mail, MapPin, Check } from 'lucide-svelte';
  import SocialIcon from './SocialIcon.svelte';
  import FieldGroup from './FieldGroup.svelte';

  interface Props {
    onSubmit?: (e: Event) => void;
    onNewsletterSubmit?: (e: Event) => void;
    openingHours?: OpeningHour[];
    closures?: ShopClosure[];
  }

  // Opening hours state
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
    class: string;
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
    onSubmit = (e: Event) => {},
    onNewsletterSubmit = (e: Event) => {},
    openingHours: initialOpeningHours = undefined,
    closures: initialClosures = undefined
  }: Props = $props();

  let cName = $state('');
  let cEmail = $state('');
  let cMessage = $state('');
  let cHp = $state(''); // honeypot — must stay empty (bots fill it)
  let submitting = $state(false);
  let submitted = $state(false);
  let formError = $state<string | null>(null);
  let fieldErrors = $state<{ name?: string; email?: string; message?: string }>({});

  let fetchedHours = $state<OpeningHour[] | null>(null);
  let fetchedClosures = $state<ShopClosure[] | null>(null);
  let hoursLoaded = $state(false);

  const openingHours = $derived(fetchedHours ?? initialOpeningHours ?? []);
  const closures = $derived(fetchedClosures ?? initialClosures ?? []);

  // Anti-spam: capture render timestamp when component mounts. Humans take
  // seconds to fill the form; bots submit instantly. Server rejects <1500ms.
  const renderedAt = Date.now();

  // Fetch opening hours on mount only if not already supplied via SSR
  $effect(() => {
    if (initialOpeningHours !== undefined && initialClosures !== undefined) return;
    async function fetchHours() {
      if (hoursLoaded) return;
      try {
        const res = await fetch('/api/opening-hours');
        if (res.ok) {
          const data = await res.json();
          fetchedHours = data.hours || [];
          fetchedClosures = data.closures || [];
          hoursLoaded = true;
        }
      } catch (e) {
        console.error('Failed to fetch opening hours:', e);
        hoursLoaded = true;
      }
    }
    fetchHours();
  });

  function formatClosureDate(value: string) {
    return new Date(`${value}T00:00:00`).toLocaleDateString('nl-NL', {
      day: 'numeric',
      month: 'short'
    });
  }

  function formatClosureWhen(c: ShopClosure) {
    return c.startDate === c.endDate
      ? formatClosureDate(c.startDate)
      : `${formatClosureDate(c.startDate)} – ${formatClosureDate(c.endDate)}`;
  }

  function formatClosureStatus(c: ShopClosure) {
    if (c.startTime && c.endTime) {
      return `Gesloten ${c.startTime.slice(0, 5)} – ${c.endTime.slice(0, 5)}`;
    }
    return 'Gesloten';
  }

  function getHoursDisplay(): HoursDisplayGroup[] {
    const dayLabels = ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'];

    const formatTime = (time: string) => {
      if (!time) return '';
      return time.split(':').slice(0, 2).join(':');
    };

    const formatDay = (dayOfWeek: number) => {
      const hours = openingHours.find((h) => h.dayOfWeek === dayOfWeek && h.isActive);
      if (!hours) return { text: 'Gesloten', class: 'text-bone-muted' };

      return {
        text: `${formatTime(hours.openTime)} – ${formatTime(hours.closeTime)} uur`,
        class: 'text-bone'
      };
    };

    const dayEntries = dayLabels.map((label, index) => ({
      label,
      ...formatDay(index + 1)
    }));

    const groups: HoursDisplayGroup[] = [];

    for (const day of dayEntries) {
      const last = groups[groups.length - 1];
      if (last && last.text === day.text && last.class === day.class) {
        const startLabel = last.label.split(' – ')[0];
        last.label = `${startLabel} – ${day.label}`;
      } else {
        groups.push({ ...day });
      }
    }

    return groups;
  }

  let hoursDisplay = $derived(getHoursDisplay());

  async function handleSubmit(e: Event) {
    e.preventDefault();
    if (submitting) return;
    submitting = true;
    formError = null;
    fieldErrors = {};
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cName,
          email: cEmail,
          message: cMessage,
          hp: cHp,
          renderTime: Date.now() - renderedAt
        })
      });
      if (res.ok) {
        submitted = true;
        cName = '';
        cEmail = '';
        cMessage = '';
        cHp = '';
      } else {
        let data: { error?: string; fields?: { name?: string; email?: string; message?: string } } | null = null;
        try {
          data = await res.json();
        } catch {
          /* non-JSON response */
        }
        formError = data?.error ?? null;
        if (data?.fields) fieldErrors = data.fields;
      }
    } catch (err) {
      formError = 'Kan geen verbinding maken met de server. Probeer het opnieuw.';
    } finally {
      submitting = false;
    }
  }
</script>

<section id="contact" class="pt-28 pb-20 md:py-section bg-surface overflow-x-clip">
  <div class="max-w-[1200px] mx-auto px-6 md:px-8">
    <div class="flex flex-col md:flex-row gap-12 md:gap-16 items-start mb-16 md:mb-24">
      <div>
        <span class="font-body text-label text-gold-500 block mb-4">BEREIK ONS IN LEIDEN</span>
        <h1 class="font-display text-heading text-bone">Contact</h1>
      </div>
      <p class="font-body text-body-lg text-bone-warm max-w-md" style="font-size: 1.125rem; line-height: 1.7; letter-spacing: 0.01em;">
        Neem contact op met vragen, of kom langs aan de Kennedylaan 9e in Leiden voor advies en styling. Altijd graag behulpzaam.
      </p>
    </div>

    <div class="grid md:grid-cols-12 gap-12">
      <!-- Left: Details -->
      <div class="md:col-span-5 space-y-12">
        <div use:reveal class="space-y-8">
          <div class="flex gap-4 sm:gap-5 items-start">
            <div class="p-3 border border-gold-500/20 text-gold-500 shrink-0">
              <Phone size={24} />
            </div>
            <div class="min-w-0 flex-1">
              <span class="block font-body text-label text-bone-muted mb-2">Telefoon</span>
              <div class="flex flex-col gap-1.5">
                <a href="tel:+31629231030" class="font-display text-gold-500 hover:text-bone transition-colors inline-flex items-center gap-2.5 group/phone" style="font-size: clamp(1.15rem, 2vw, 1.35rem); line-height: 1.3; font-weight: 500;">
                  <span class="font-body text-[0.65rem] tracking-[0.15em] uppercase text-bone-muted/70 group-hover/phone:text-gold-500/80 transition-colors">Mobiel</span>
                  06 29 23 10 30
                </a>
                <a href="tel:+31712400707" class="font-display text-gold-500 hover:text-bone transition-colors inline-flex items-center gap-2.5 group/phone-2" style="font-size: clamp(1.15rem, 2vw, 1.35rem); line-height: 1.3; font-weight: 500;">
                  <span class="font-body text-[0.65rem] tracking-[0.15em] uppercase text-bone-muted/70 group-hover/phone-2:text-gold-500/80 transition-colors">Vast</span>
                  071 240 07 07
                </a>
              </div>
            </div>
          </div>
          <div class="flex gap-4 sm:gap-5 items-start">
            <div class="p-3 border border-gold-500/20 text-gold-500 shrink-0">
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.372-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
              </svg>
            </div>
            <div class="min-w-0 flex-1">
              <span class="block font-body text-label text-bone-muted mb-1">WhatsApp</span>
              <a href="https://wa.me/31629231030" target="_blank" rel="noopener noreferrer"
                 class="font-display text-subheading text-gold-500 hover:text-bone transition-colors"
                 style="font-size: clamp(1.125rem, 2vw, 1.5rem); line-height: 1.3; font-weight: 500;">
                Chat met ons
              </a>
            </div>
          </div>
          <div class="flex gap-4 sm:gap-5 items-start">
            <div class="p-3 border border-gold-500/20 text-gold-500 shrink-0">
              <Mail size={24} />
            </div>
            <div class="min-w-0 flex-1">
              <span class="block font-body text-label text-bone-muted mb-1">E-mail</span>
              <a href="mailto:info@cyrusbarbershop.nl" class="font-display text-bone hover:text-gold-500 transition-colors break-all" style="font-size: clamp(1rem, 3.8vw, 1.35rem); line-height: 1.3; font-weight: 500;">info@cyrusbarbershop.nl</a>
            </div>
          </div>
          <div class="flex gap-4 sm:gap-5 items-start">
            <div class="p-3 border border-gold-500/20 text-gold-500 shrink-0">
              <MapPin size={24} />
            </div>
            <div class="min-w-0 flex-1">
              <span class="block font-body text-label text-bone-muted mb-1">Locatie</span>
              <a href="https://www.google.com/maps/search/?api=1&query=Cyrus+Barbershop+Kennedylaan+9e+2324+ER+Leiden" target="_blank" rel="noopener noreferrer" aria-label="Open adres in Google Maps" class="font-display text-subheading text-bone hover:text-gold-500 transition-colors" style="font-size: clamp(1.125rem, 2vw, 1.5rem); line-height: 1.3; font-weight: 500;">Kennedylaan 9e<br/>2324 ER Leiden</a>
            </div>
          </div>
        </div>

        <div use:reveal={{ delay: 2 }} class="p-5 sm:p-8 md:p-10 bg-surface-low border border-white/5">
          <h2 class="font-display text-subheading text-gold-500 mb-6 sm:mb-8 pb-4 border-b border-gold-500/15" style="font-size: clamp(1.125rem, 2vw, 1.5rem); line-height: 1.3; font-weight: 500;">Openingstijden</h2>
          <div class="space-y-4 sm:space-y-5">
            {#each hoursDisplay as group}
              <div class="flex flex-wrap sm:flex-nowrap justify-between items-baseline gap-x-3 gap-y-1 font-body text-label uppercase">
                <span class="flex items-center sm:flex-1 min-w-0">{group.label}<span class="leader hidden sm:block"></span></span>
                <span class="whitespace-nowrap {group.class}">{group.text}</span>
              </div>
            {/each}
          </div>
          {#if closures.length > 0}
            <div class="mt-8 pt-6 border-t border-gold-500/15 space-y-3">
              <span class="block font-body text-label text-gold-500 uppercase">Afwijkende openingstijden</span>
              {#each closures as closure (closure.id)}
                <div class="flex flex-wrap justify-between items-baseline gap-x-4 gap-y-1 font-body text-xs">
                  <span class="text-bone">
                    {formatClosureWhen(closure)}{closure.reason ? ` (${closure.reason})` : ''}
                  </span>
                  <span class="whitespace-nowrap text-gold-500/90 uppercase">{formatClosureStatus(closure)}</span>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      </div>

      <!-- Right: Form -->
      <div class="md:col-span-7 space-y-10">
        <div use:reveal={{ direction: 'right' }}>
          <h2 class="font-display text-subheading text-bone mb-8">Stuur ons een Bericht</h2>
          <form class="grid md:grid-cols-2 gap-8" onsubmit={handleSubmit} novalidate>
            <!-- Honeypot: invisible to humans, irresistible to bots. Real users
                 won't fill it because the label says "leave this empty". -->
            <div class="hp-field" aria-hidden="true">
              <label for="cHp">Laat dit veld leeg</label>
              <input
                id="cHp"
                type="text"
                bind:value={cHp}
                tabindex="-1"
                autocomplete="off"
                name="hp"
              />
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-8 md:col-span-2">
              <div>
                <FieldGroup id="cName" label="Naam" bind:value={cName} required />
                {#if fieldErrors.name}
                  <p class="mt-2 text-sm text-red-400 font-body">{fieldErrors.name}</p>
                {/if}
              </div>
              <div>
                <FieldGroup type="email" id="cEmail" label="E-mailadres" bind:value={cEmail} required />
                {#if fieldErrors.email}
                  <p class="mt-2 text-sm text-red-400 font-body">{fieldErrors.email}</p>
                {/if}
              </div>
            </div>
            <div class="md:col-span-2">
              <FieldGroup id="cMessage" label="Bericht" bind:value={cMessage} rows={4} cls="md:col-span-2" />
              {#if fieldErrors.message}
                <p class="mt-2 text-sm text-red-400 font-body">{fieldErrors.message}</p>
              {/if}
            </div>
            <div class="md:col-span-2 pt-2 space-y-4">
              {#if formError && Object.keys(fieldErrors).length === 0}
                <p class="text-red-400 font-body text-label" role="alert">{formError}</p>
              {/if}
              <button
                type="submit"
                class="btn-outline w-full sm:w-auto px-6 sm:px-12 py-4 border-gold-500/40 text-gold-500 hover:bg-gold-500 hover:text-surface disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={submitting}
              >
                {submitting ? 'Verzenden…' : 'Verzend Bericht'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

    <!-- Contact Success Modal -->
    {#if submitted}
      <div class="booking-success show" aria-modal="true" role="dialog">
        <div class="w-full max-w-md max-h-[90dvh] overflow-y-auto text-center p-6 sm:p-12 border border-gold-500/20 bg-surface-base">
          <div class="flex justify-center items-center text-gold-500 mb-6">
            <Check class="w-16 h-16 sm:w-24 sm:h-24" strokeWidth={1.5} />
          </div>
          <h2 class="font-display text-heading text-bone mb-4">Bericht Verstuurd</h2>
          <p class="text-bone-warm font-body mb-8">
            Dank je wel. We hebben je bericht ontvangen en nemen zo snel mogelijk contact met je op.
          </p>
          <button
            onclick={() => (submitted = false)}
            class="btn-outline border-gold-500/40 text-gold-500 hover:bg-gold-500 hover:text-surface"
          >
            Sluiten
          </button>
        </div>
      </div>
    {/if}

    <!-- Social Links -->
   
    
  </div>
</section>
<section id="socialMedia" class="py-section bg-surface-low overflow-hidden">
  <div class="max-w-[1200px] mx-auto px-6 md:px-8 text-center">
    <h2 use:reveal class="font-display text-subheading text-bone mb-10" style="font-size: clamp(1.25rem, 2vw, 1.5rem); line-height: 1.3; font-weight: 500;">Volg ons op social media</h2>
    <div class="flex justify-center gap-10">
      <a href="https://www.instagram.com/cyrusbarbershop/" target="_blank" rel="noopener noreferrer" use:reveal={{ delay: 1 }} aria-label="Instagram" class="group flex flex-col items-center gap-3">
        <div class="w-14 h-14 rounded-full border border-bone-muted/20 flex items-center justify-center group-hover:border-gold-500 transition-colors">
          <SocialIcon name="instagram" size={24} class="text-bone-warm group-hover:text-gold-500 transition-colors" />
        </div>
        <span class="font-body text-label text-bone-muted group-hover:text-gold-500 transition-colors">Instagram</span>
      </a>
      <!-- <a href="#" use:reveal={{ delay: 3 }} class="group flex flex-col items-center gap-3">
        <div class="w-14 h-14 rounded-full border border-bone-muted/20 flex items-center justify-center group-hover:border-gold-500 transition-colors">
          <Scissors class="text-bone-warm group-hover:text-gold-500 transition-colors" size={24} />
        </div>
        <span class="font-body text-label text-bone-muted group-hover:text-gold-500 transition-colors">Journal</span>
      </a> -->
    </div>
  </div>
</section>
