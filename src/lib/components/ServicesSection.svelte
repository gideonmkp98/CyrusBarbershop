<script lang="ts">
  import { reveal } from '$lib/actions/reveal';
  import { Scissors, Diamond } from 'lucide-svelte';
  import ServiceItem from './ServiceItem.svelte';

  interface Service {
    id: number;
    name: string;
    slug: string;
    description: string | null;
    price: string;
    duration: number;
    category: string;
    isSignature: boolean;
    displayOrder: number;
    isActive: boolean;
  }

  interface Props {
    services?: Service[];
  }

  let { services = [] } = $props<Props>();

  // Group services by category, excluding signature services from regular categories
  const signatureServices = $derived(services.filter(s => s.isSignature));
  const hairServices = $derived(services.filter(s => s.category === 'hair' && !s.isSignature));
  const beardServices = $derived(services.filter(s => s.category === 'beard' && !s.isSignature));
  const extraServices = $derived(services.filter(s => s.category === 'extra' && !s.isSignature));
</script>

<section id="services" class="pt-28 pb-20 md:py-section bg-surface-low">
  <div class="max-w-[1200px] mx-auto px-6 md:px-8">
    <div class="text-center mb-16 md:mb-24">
      <span class="font-body text-label text-gold-500 block mb-4">ONZE BEHANDELINGEN IN LEIDEN</span>
      <h1 class="font-display text-heading text-bone">Vakwerk Met Precisie</h1>
      <div class="section-divider mx-auto mt-6"></div>
    </div>

    <div class="grid lg:grid-cols-12 gap-12 lg:gap-16">
      <!-- Sidebar -->
      <div class="lg:col-span-4 lg:sticky lg:top-32 lg:self-start space-y-8">
        <div use:reveal>
          <p class="font-body text-body-lg text-bone-warm mb-8" style="font-size: 1.125rem; line-height: 1.7; letter-spacing: 0.01em;">
            We combineren klassieke barbering met moderne technieken. Elke behandeling begint met een goed gesprek over wat jij wilt.
          </p>
          <div class="space-y-5">
            <div class="flex items-center gap-4 group">
              <Scissors class="text-gold-500 text-2xl" />
              <span class="font-body text-label text-bone-warm group-hover:text-gold-400 transition-colors">Perfecte Kapsels</span>
            </div>
            <div class="flex items-center gap-4 group">
              <Diamond class="text-gold-500 text-2xl" />
              <span class="font-body text-label text-bone-warm group-hover:text-gold-400 transition-colors">Premium Producten</span>
            </div>
            <div class="flex items-center gap-4 group">
              <Diamond class="text-gold-500 text-2xl" />
              <span class="font-body text-label text-bone-warm group-hover:text-gold-400 transition-colors">Ontspannen Atmosfeer</span>
            </div>
          </div>
        </div>
        <div use:reveal={{ delay: 2 }} class="overflow-hidden">
          <picture>
            <source
              type="image/webp"
              srcset="/images/barberchair1-800.webp 800w, /images/barberchair1-1600.webp 1600w"
              sizes="(max-width: 1024px) 100vw, 33vw"
            />
            <img
              src="/images/barberchair1.jpeg"
              alt="Klassieke barbiersstoel bij Cyrus Barbershop in Leiden"
              class="w-full h-64 object-cover grayscale hover:grayscale-0 transition-all duration-700"
              loading="lazy"
              decoding="async"
              width="1600"
              height="1200"
            />
          </picture>
        </div>
      </div>

      <!-- Service List -->
      <div class="lg:col-span-8 space-y-16">
        <!-- Hair Services -->
        {#if hairServices.length > 0}
          <div>
            <h2 use:reveal class="font-body text-label text-bone-muted uppercase tracking-[0.3em] mb-10 flex items-center gap-4">
              <span>01</span>
              <span class="h-px bg-bone-muted/20 flex-grow"></span>
              <span>Haarwerk</span>
            </h2>
            <div class="space-y-2">
              {#each hairServices as service, i}
                <ServiceItem
                  name={service.name}
                  price={+service.price}
                  duration={service.duration}
                  description={service.description ?? undefined}
                  headingTag="h3"
                  revealOpts={{ delay: i + 1 }}
                />
              {/each}
            </div>
          </div>
        {/if}

        <!-- Beard & Face -->
        {#if beardServices.length > 0}
          <div>
            <h2 use:reveal class="font-body text-label text-bone-muted uppercase tracking-[0.3em] mb-10 flex items-center gap-4">
              <span>02</span>
              <span class="h-px bg-bone-muted/20 flex-grow"></span>
              <span>Baardverzorging</span>
            </h2>
            <div class="space-y-2">
              {#each beardServices as service, i}
                <ServiceItem
                  name={service.name}
                  price={+service.price}
                  duration={service.duration}
                  description={service.description ?? undefined}
                  headingTag="h3"
                  revealOpts={{ delay: i + 1 }}
                />
              {/each}
            </div>
          </div>
        {/if}

        <!-- Extras -->
        {#if extraServices.length > 0}
          <div>
            <h2 use:reveal class="font-body text-label text-bone-muted uppercase tracking-[0.3em] mb-10 flex items-center gap-4">
              <span>03</span>
              <span class="h-px bg-bone-muted/20 flex-grow"></span>
              <span>Extra's</span>
            </h2>
            <div class="space-y-2">
              {#each extraServices as service, i}
                <ServiceItem
                  name={service.name}
                  price={+service.price}
                  duration={service.duration}
                  description={service.description ?? undefined}
                  headingTag="h3"
                  revealOpts={{ delay: i + 1 }}
                />
              {/each}
            </div>
            <p class="font-body text-sm text-bone-muted/60 mt-4 max-w-lg">
              Extra's zijn los bij te boeken bovenop een behandeling. Voeg ze toe tijdens het boeken.
            </p>
          </div>
        {/if}

        <!-- Signature Packages -->
        {#if signatureServices.length > 0}
          {#each signatureServices as service}
            <div use:reveal class="bg-surface-base p-6 sm:p-8 md:p-12 relative overflow-hidden group">
              <Diamond class="absolute -top-12 -right-12 text-[8rem] text-gold-500/5" style="font-display: leading-none; user-select: none;" />
              <h2 class="font-body text-label text-gold-500 block mb-6 tracking-[0.3em]">COMPLEET PAKKET</h2>
              <div class="flex flex-wrap sm:flex-nowrap items-baseline justify-between gap-x-4 gap-y-2 mb-6 relative z-10">
                <h3 class="font-display text-heading text-bone italic min-w-0">{service.name}</h3>
                <div class="leader hidden sm:block"></div>
                <span class="font-display text-heading text-gold-500 shrink-0 whitespace-nowrap">€{service.price}</span>
              </div>
              {#if service.description}
                <p class="text-bone-warm text-body-lg mb-10 max-w-xl relative z-10" style="font-size: 1.125rem; line-height: 1.7; letter-spacing: 0.01em;">
                  {service.description}
                </p>
              {/if}
              <a href="/booking" class="btn-outline inline-block w-full sm:w-auto text-center">Kies dit Pakket</a>
            </div>
          {/each}
        {/if}
      </div>
    </div>
  </div>
</section>
