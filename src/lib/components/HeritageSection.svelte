<script lang="ts">
  import { reveal } from '$lib/actions/reveal';
</script>

<section id="heritage" class="pt-28 pb-20 md:py-section bg-surface overflow-x-clip">
  <div class="max-w-[1200px] mx-auto px-6 md:px-8">
    <div class="grid md:grid-cols-2 gap-12 md:gap-20 items-start">
      <!-- Text -->
      <div class="order-1 md:order-2 pt-4 md:pt-8">
        <span class="font-body text-label text-gold-500 block mb-6">SINDS 2025 · LEIDEN</span>

        <h1 class="font-display text-heading text-bone mb-10 leading-[1.1]">
          Over Cyrus<br/>Barbershop
        </h1>

        <p class="font-body text-body-lg text-bone-warm mb-6 max-w-md leading-relaxed">
          De naam Cyrus is geïnspireerd op Cyrus de Grote, een van de meest gerespecteerde leiders uit de geschiedenis. Hij stond bekend om zijn wijsheid, visie, rechtvaardigheid en respect.
        </p>

        <div class="w-10 h-px bg-gold-500/30 mb-6"></div>

        <p use:reveal={{ delay: 2 }} class="font-body text-body text-bone-warm/70 mb-6 max-w-md leading-[1.8]">
          In onze barbershop in Leiden vormen deze principes de basis van alles wat we doen. Wij geloven dat een bezoek aan Cyrus Barbershop meer is dan alleen een knip- of scheerbeurt. Het is een moment van aandacht, vakmanschap en persoonlijke verzorging.
        </p>

        <p use:reveal={{ delay: 3 }} class="font-body text-body text-bone-warm/70 mb-6 max-w-md leading-[1.8]">
          Onze barbers aan de Kennedylaan combineren traditionele technieken met moderne stijl, waarbij kwaliteit, gastvrijheid en respect voor iedere klant centraal staan.
        </p>

        <blockquote use:reveal={{ delay: 4 }} class="font-body text-bone-warm/80 pl-6 italic relative before:content-[''] before:absolute before:left-0 before:top-0 before:w-[2px] before:h-full before:bg-gold-500/40" style="font-size: 1rem; line-height: 1.7;">
          "Karakter, klasse en vakmanschap - samengebracht in een ervaring die verder gaat dan alleen haarverzorging."
        </blockquote>
      </div>

      <!-- Image -->
      <div class="order-2 md:order-1 relative">
        <div class="aspect-[4/5] overflow-hidden">
          <picture>
            <source
              type="image/webp"
              srcset="/images/storefromdesk-800.webp 800w, /images/storefromdesk-1600.webp 1600w"
              sizes="(max-width: 768px) 100vw, 50vw"
            />
            <img
              src="/images/storefromdesk.jpeg"
              alt="Interieur en receptie van Cyrus Barbershop aan de Kennedylaan in Leiden"
              class="w-full h-full object-cover grayscale hover:grayscale-0 transition-all duration-700"
              loading="eager"
              decoding="async"
              width="1600"
              height="1200"
            />
          </picture>
        </div>
        <div class="absolute -bottom-3 -left-3 sm:-bottom-6 sm:-left-6 w-32 h-32 sm:w-48 sm:h-48 border border-gold-500/10 -z-10"></div>
      </div>
    </div>
  </div>
</section>
