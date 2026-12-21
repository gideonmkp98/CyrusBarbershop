<script lang="ts">
  interface Props {
    heroRevealed?: boolean;
    heroOffset?: number;
  }

  let { heroRevealed = true, heroOffset = 0 }: Props = $props();

  const heroTitleText = 'CYRUS BARBERSHOP';
  let charOffset = 0;
  const heroWords = heroTitleText.split(' ').map((word) => {
    const chars = [...word].map((char, idx) => ({
      char,
      index: charOffset + idx
    }));
    charOffset += word.length + 1;
    return chars;
  });
</script>

<section id="hero" class="relative min-h-[100svh] flex items-center justify-center overflow-hidden pt-24 pb-16 sm:py-24">
  <div class="absolute inset-0 z-0">
    <picture>
      <source
        type="image/webp"
        srcset="/images/storefrombehind-800.webp 800w, /images/storefrombehind-1600.webp 1600w"
        sizes="100vw"
      />
      <img
        src="/images/storefrombehind.jpeg"
        alt="Interieur van Cyrus Barbershop aan de Kennedylaan 9e in Leiden"
        width="1600"
        height="1200"
        class="hero-image w-full h-full object-cover scale-110 opacity-60"
        style="transform: scale(1.1) translateY({heroOffset}px)"
        fetchpriority="high"
        loading="eager"
        decoding="async"
      />
    </picture>
    <div class="hero-overlay absolute inset-0"></div>
  </div>

  <div class="relative z-10 text-center w-full max-w-[1200px] px-6">
    <div class="mb-6 sm:mb-8">
      <picture>
        <source type="image/webp" srcset="/images/logo-192.webp" />
        <img
          src="/images/logo.jpeg"
          alt="Cyrus Barbershop logo"
          width="96"
          height="96"
          class="w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 mx-auto object-contain rounded-full border border-gold-500/20 p-1"
          loading="eager"
          decoding="async"
        />
      </picture>
    </div>

    <p class="font-body text-label text-gold-500 uppercase tracking-[0.22em] mb-4">
      BARBERSHOP IN LEIDEN · KENNEDYLAAN 9E
    </p>

    <h1
      class="font-display text-display text-gold-300 mb-6 char-reveal"
      id="heroTitle"
      class:revealed={heroRevealed}
    >
      <span class="sr-only">Cyrus Barbershop</span>
      {#each heroWords as wordChars}
        <span class="char-word" aria-hidden="true">
          {#each wordChars as item}
            <span
              class="char"
              style="transition-delay: {0.03 * item.index}s"
            >{item.char}</span>
          {/each}
        </span>
      {/each}
    </h1>

    <p class="font-display text-subheading text-bone-warm italic mb-8 sm:mb-12 tracking-wide">
      Precision Cuts, Timeless Style.
    </p>

    <div class="section-divider mx-auto mb-8 sm:mb-12"></div>

    <div class="flex flex-col sm:flex-row gap-3 sm:gap-4 justify-center w-full max-w-sm sm:max-w-none mx-auto">
      <a href="/booking" class="btn-primary w-full sm:w-auto text-center px-6 sm:px-12 py-4 sm:py-5">Maak een Afspraak</a>
      <a href="/services" class="btn-outline w-full sm:w-auto text-center px-6 sm:px-12 py-4 sm:py-5">Bekijk Behandelingen</a>
    </div>
  </div>

  <div class="absolute bottom-4 sm:bottom-8 left-1/2 -translate-x-1/2 z-10" aria-hidden="true">
    <div class="w-[1px] h-8 sm:h-12 bg-gradient-to-b from-transparent to-gold-500/50 animate-pulse"></div>
  </div>
</section>
