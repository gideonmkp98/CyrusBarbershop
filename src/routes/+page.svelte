<script lang="ts">
  import { onMount } from 'svelte';
  import { reveal } from '$lib/actions/reveal';
  import HeroSection from '$lib/components/HeroSection.svelte';
  import { buildFaqSchema, safeJsonLd, type FaqItem } from '$lib/seo';
  import { Scissors, Calendar, MapPin, ChevronDown } from 'lucide-svelte';

  let { data } = $props();

  let heroOffset = $state(0);

  onMount(() => {
    const onScroll = () => {
      if (window.scrollY < window.innerHeight) {
        heroOffset = window.scrollY * 0.3;
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  });

  const featureCards = [
    {
      href: '/services',
      label: 'BEHANDELINGEN',
      title: 'Waar traditie en stijl samenkomen',
      description: 'Herenknippen, skin fades, baardtrim en warme scheerbeurt met echte aandacht voor jouw look.',
      icon: Scissors
    },
    {
      href: '/booking',
      label: 'RESERVEREN',
      title: 'Boek je Stoel',
      description: 'Online reserveren zorgt ervoor dat je de aandacht krijgt die je verdient. Kies je behandeling, barber en tijd.',
      icon: Calendar
    },
    {
      href: '/contact',
      label: 'LOCATIE LEIDEN',
      title: 'Kom Langs',
      description: 'Bezoek onze barbershop aan de Kennedylaan 9e in Leiden of neem contact op voor vragen en walk-in opties.',
      icon: MapPin
    }
  ];

  const featuredServices = $derived(
    (data?.services ?? [])
      .filter((s) => s.category !== 'extra')
      .slice(0, 6)
  );

  const faqs: FaqItem[] = [
    {
      question: 'Waar zit Cyrus Barbershop in Leiden?',
      answer:
        'Je vindt Cyrus Barbershop aan de Kennedylaan 9e, 2324 ER Leiden (Leiden Zuidwest). Je kunt gemakkelijk in de buurt parkeren en we zijn goed bereikbaar met de fiets en het openbaar vervoer.'
    },
    {
      question: 'Moet ik een afspraak maken of kan ik ook binnenlopen (walk-in)?',
      answer:
        'Je bent altijd welkom om binnen te lopen als er plek is, maar online reserveren garandeert je favoriete barber en tijdstip zonder wachttijd. Online boeken kan tot 10 weken vooruit.'
    },
    {
      question: 'Welke behandelingen bieden jullie aan?',
      answer:
        'Wij zijn gespecialiseerd in herenknippen, skin fades, klassieke coupes, baardtrim en -design, warme scheerbeurten met stoom en complete grooming-pakketten zoals The Works.'
    },
    {
      question: 'Hoe kan ik een afspraak annuleren of verzetten?',
      answer:
        'Wil je je afspraak wijzigen of annuleren? Laat het ons minimaal 24 uur van tevoren telefonisch (06 29 23 10 30 of 071 240 07 07), via WhatsApp of per e-mail weten.'
    },
    {
      question: 'Hoe kan ik betalen in de barbershop?',
      answer:
        'Betalen doe je eenvoudig na afloop van je behandeling in onze shop in Leiden. Alle vermelde prijzen op de website zijn in euro’s en inclusief btw.'
    }
  ];

  const faqSchema = buildFaqSchema(faqs);

  function formatPrice(price: string | number): string {
    const num = Number(price);
    if (!Number.isFinite(num)) return `€${price}`;
    return num % 1 === 0 ? `€${num.toFixed(0)}` : `€${num.toFixed(2).replace('.', ',')}`;
  }

  const pageTitle = 'Cyrus Barbershop Leiden | Herenkapper, Skin Fade & Baardverzorging';
  const pageDescription =
    'Cyrus Barbershop aan de Kennedylaan 9e in Leiden. Specialist in herenknippen, skin fades, baardverzorging en warme scheerbeurten. Boek direct online je afspraak.';
</script>

<svelte:head>
  <title>{pageTitle}</title>
  <meta name="description" content={pageDescription} />
  <meta property="og:title" content={pageTitle} />
  <meta property="og:description" content={pageDescription} />
  <meta name="twitter:title" content={pageTitle} />
  <meta name="twitter:description" content={pageDescription} />
  <link
    rel="preload"
    as="image"
    href="/images/storefrombehind-1600.webp"
    imagesrcset="/images/storefrombehind-800.webp 800w, /images/storefrombehind-1600.webp 1600w"
    imagesizes="100vw"
    type="image/webp"
  />
  {@html `<script type="application/ld+json">${safeJsonLd(faqSchema)}</script>`}
</svelte:head>

<HeroSection heroRevealed={true} {heroOffset} />

<!-- Intro strip -->
<section id="intro" class="py-20 bg-surface">
  <div class="max-w-[1200px] mx-auto px-6 md:px-8 text-center">
    <div use:reveal class="section-divider mx-auto mb-8"></div>
    <h2 use:reveal={{ delay: 1 }} class="font-display text-subheading text-bone-warm italic mb-4">
      Vakwerk sinds 2025 — Barbershop in Leiden
    </h2>
    <p use:reveal={{ delay: 2 }} class="font-body text-body-lg text-bone-muted max-w-xl mx-auto" style="font-size: 1.125rem; line-height: 1.7; letter-spacing: 0.01em;">
      Een barbershop aan de Kennedylaan in Leiden gericht op vakmanschap, authenticiteit en het principe dat elk kapsel telt — van strakke skin fades tot klassieke baardverzorging.
    </p>
  </div>
</section>

<!-- Feature cards -->
<section class="py-16 md:py-section bg-surface-low">
  <div class="max-w-[1200px] mx-auto px-6 md:px-8">
    <h2 class="sr-only">Ontdek Cyrus Barbershop</h2>
    <div class="grid md:grid-cols-3 gap-6 md:gap-8">
      {#each featureCards as card, i}
        {@const Icon = card.icon}
        <a
          href={card.href}
          use:reveal={{ delay: i + 1 }}
          class="group bg-surface-base p-6 sm:p-8 md:p-10 border border-white/5 hover:border-gold-500/20 transition-all duration-500 relative overflow-hidden"
        >
          <div class="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-gold-500/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
          <Icon class="text-gold-500 text-3xl block mb-6" />
          <span class="font-body text-label text-gold-500 block mb-3">{card.label}</span>
          <h3 class="font-display text-subheading text-bone mb-3 group-hover:text-gold-400 transition-colors">{card.title}</h3>
          <p class="font-body text-body text-bone-warm" style="font-size: 1rem; line-height: 1.7; letter-spacing: 0.01em;">{card.description}</p>
          <span class="inline-block mt-6 font-body text-label text-gold-500 group-hover:translate-x-1 transition-transform">&rarr;</span>
        </a>
      {/each}
    </div>
  </div>
</section>

{#if featuredServices.length > 0}
  <!-- Populaire behandelingen -->
  <section class="py-16 md:py-section bg-surface border-t border-white/5">
    <div class="max-w-[1200px] mx-auto px-6 md:px-8">
      <div class="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
        <div>
          <span use:reveal class="font-body text-label text-gold-500 block mb-3">BEHANDELINGEN IN LEIDEN</span>
          <h2 use:reveal={{ delay: 1 }} class="font-display text-heading text-bone">Populaire Behandelingen</h2>
        </div>
        <a href="/services" class="font-body text-label text-gold-500 hover:text-gold-400 transition-colors uppercase">
          Alle behandelingen &amp; prijzen &rarr;
        </a>
      </div>

      <div class="grid md:grid-cols-2 gap-4 sm:gap-6">
        {#each featuredServices as service, i}
          <div
            use:reveal={{ delay: (i % 2) + 1 }}
            class="bg-surface-low p-6 sm:p-7 border border-white/5 hover:border-gold-500/20 transition-colors"
          >
            <div class="flex items-baseline justify-between gap-3 mb-2">
              <h3 class="font-display text-subheading text-bone min-w-0">{service.name}</h3>
              <div class="leader hidden sm:block"></div>
              <span class="font-display text-subheading text-gold-500 shrink-0 whitespace-nowrap">{formatPrice(service.price)}</span>
            </div>
            <p class="font-body text-xs text-bone-muted mb-2">{service.duration} min</p>
            {#if service.description}
              <p class="font-body text-sm text-bone-warm leading-relaxed">{service.description}</p>
            {/if}
          </div>
        {/each}
      </div>

      <div class="mt-10 text-center">
        <a href="/booking" class="btn-primary inline-block">Direct Afspraak Maken</a>
      </div>
    </div>
  </section>
{/if}

<!-- Veelgestelde vragen -->
<section id="faq" class="py-16 md:py-section bg-surface-low border-t border-white/5">
  <div class="max-w-[900px] mx-auto px-6 md:px-8">
    <div class="text-center mb-12">
      <span use:reveal class="font-body text-label text-gold-500 block mb-3">VEELGESTELDE VRAGEN</span>
      <h2 use:reveal={{ delay: 1 }} class="font-display text-heading text-bone">Goed om te weten</h2>
      <div use:reveal={{ delay: 2 }} class="section-divider mx-auto mt-6"></div>
    </div>

    <div class="space-y-4">
      {#each faqs as faq}
        <details class="group bg-surface-base border border-white/5 open:border-gold-500/25 transition-colors">
          <summary class="flex items-center justify-between gap-4 p-6 cursor-pointer list-none font-display text-base sm:text-lg text-bone hover:text-gold-400 transition-colors">
            <span>{faq.question}</span>
            <ChevronDown size={18} class="text-gold-500 shrink-0 transition-transform duration-300 group-open:rotate-180" />
          </summary>
          <div class="px-6 pb-6 font-body text-body text-bone-warm leading-relaxed border-t border-white/5 pt-4">
            {faq.answer}
          </div>
        </details>
      {/each}
    </div>
  </div>
</section>
