<script lang="ts">
  import HeritageSection from '$lib/components/HeritageSection.svelte';
  import GallerySection from '$lib/components/GallerySection.svelte';
  import { buildBreadcrumbSchema, safeJsonLd } from '$lib/seo';

  const pageTitle = 'Over Cyrus Barbershop in Leiden | Vakmanschap & Stijl';
  const pageDescription =
    'Maak kennis met Cyrus Barbershop aan de Kennedylaan 9e in Leiden. Ontdek ons verhaal, onze visie op traditioneel barbiervakmanschap en bekijk een impressie van de zaak.';

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Over ons', path: '/about' }
  ]);
</script>

<svelte:head>
  <title>{pageTitle}</title>
  <meta name="description" content={pageDescription} />
  <meta property="og:title" content={pageTitle} />
  <meta property="og:description" content={pageDescription} />
  <meta name="twitter:title" content={pageTitle} />
  <meta name="twitter:description" content={pageDescription} />
  {@html `<script type="application/ld+json">${safeJsonLd(breadcrumbSchema)}</script>`}
</svelte:head>

<HeritageSection />

<GallerySection />
