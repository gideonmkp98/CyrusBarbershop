<script lang="ts">
  import ContactSection from '$lib/components/ContactSection.svelte';
  import { buildBreadcrumbSchema, safeJsonLd } from '$lib/seo';

  let { data } = $props();

  const pageTitle = 'Contact, Adres & Openingstijden | Cyrus Barbershop Leiden';
  const pageDescription =
    'Bezoek Cyrus Barbershop aan de Kennedylaan 9e, 2324 ER Leiden. Bekijk actuele openingstijden, bel 06 29 23 10 30 of 071 240 07 07, stuur een WhatsApp of mail ons.';

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Contact', path: '/contact' }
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

<ContactSection
  onSubmit={() => {}}
  openingHours={data?.openingHours}
  closures={data?.closures}
/>
