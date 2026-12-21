<script lang="ts">
  import ServicesSection from '$lib/components/ServicesSection.svelte';
  import CtaSection from '$lib/components/CtaSection.svelte';
  import { buildBreadcrumbSchema, buildServicesSchema, safeJsonLd } from '$lib/seo';

  let { data } = $props();

  const pageTitle = 'Behandelingen & Prijzen | Cyrus Barbershop Leiden';
  const pageDescription =
    'Bekijk alle behandelingen en prijzen van Cyrus Barbershop in Leiden: herenknippen, skin fades, baardtrim, warme scheerbeurt en complete grooming-pakketten.';

  const servicesSchema = $derived(buildServicesSchema(data.services ?? []));
  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Behandelingen', path: '/services' }
  ]);
</script>

<svelte:head>
  <title>{pageTitle}</title>
  <meta name="description" content={pageDescription} />
  <meta property="og:title" content={pageTitle} />
  <meta property="og:description" content={pageDescription} />
  <meta name="twitter:title" content={pageTitle} />
  <meta name="twitter:description" content={pageDescription} />
  {@html `<script type="application/ld+json">${safeJsonLd(servicesSchema)}</script>`}
  {@html `<script type="application/ld+json">${safeJsonLd(breadcrumbSchema)}</script>`}
</svelte:head>

<ServicesSection services={data.services} />

<CtaSection />
