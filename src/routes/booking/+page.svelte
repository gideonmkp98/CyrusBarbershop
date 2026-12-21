<script lang="ts">
  import BookingSection from '$lib/components/BookingSection.svelte';
  import { buildBreadcrumbSchema, safeJsonLd } from '$lib/seo';

  let { data } = $props();

  const pageTitle = 'Online Afspraak Maken | Cyrus Barbershop Leiden';
  const pageDescription =
    'Plan eenvoudig online je afspraak bij Cyrus Barbershop aan de Kennedylaan 9e in Leiden. Kies je behandeling, favoriete barber, datum en tijdstip.';

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Afspraak maken', path: '/booking' }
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

<BookingSection services={data.services} bookingEnabled={data.bookingEnabled} />
