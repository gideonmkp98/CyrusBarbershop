<script lang="ts">
  import { reveal } from '$lib/actions/reveal';

  const galleryItems = [
    {
      name: 'barberchair2',
      alt: 'Klassieke barbiersstoel bij Cyrus Barbershop in Leiden',
      offsetClass: ''
    },
    {
      name: 'storefromdesk',
      alt: 'Werkplek en balie van Cyrus Barbershop Leiden',
      offsetClass: 'mt-6 md:mt-10'
    },
    {
      name: 'barberchair1',
      alt: 'Sfeervol interieur van onze barbershop aan de Kennedylaan',
      offsetClass: ''
    },
    {
      name: 'storefrombehind',
      alt: 'Overzicht van de barbershop bij Cyrus Barbershop in Leiden',
      offsetClass: 'mt-6 md:mt-10'
    }
  ];
</script>

<section id="gallery" class="py-section bg-surface-low overflow-hidden">
  <div class="max-w-[1200px] mx-auto px-6 md:px-8">
    <div class="text-center mb-16">
      <span use:reveal class="font-body text-label text-gold-500 block mb-4">DE PLEK VOOR JOUW STIJL</span>
      <h2 use:reveal={{ delay: 1 }} class="font-display text-heading text-bone">De Barbershop</h2>
      <div use:reveal={{ delay: 2 }} class="section-divider mx-auto mt-6"></div>
    </div>

    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
      {#each galleryItems as item, i}
        <div use:reveal={{ delay: i }} class="gallery-item relative aspect-[3/4] {item.offsetClass}">
          <picture>
            <source
              type="image/webp"
              srcset="/images/{item.name}-800.webp 800w, /images/{item.name}-1600.webp 1600w"
              sizes="(max-width: 768px) 50vw, 25vw"
            />
            <img
              src="/images/{item.name}.jpeg"
              alt={item.alt}
              class="w-full h-full object-cover"
              loading="lazy"
              decoding="async"
              width="1600"
              height="1200"
            />
          </picture>
        </div>
      {/each}
    </div>
  </div>
</section>
