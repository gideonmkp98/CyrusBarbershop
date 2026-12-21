<script lang="ts">
  import { page } from '$app/state';
  import '../app.css';
  import { onMount } from 'svelte';
  import { scrollStore } from '$lib/stores/scroll';
  import { showGlobalNav, showGlobalFooter } from '$lib/stores/layout';
  import {
    BUSINESS,
    buildBarberShopSchema,
    canonicalUrl,
    getSiteUrl,
    safeJsonLd
  } from '$lib/seo';
  import GrainOverlay from '$lib/components/GrainOverlay.svelte';
  import ScrollProgress from '$lib/components/ScrollProgress.svelte';
  import Toast from '$lib/components/Toast.svelte';
  import Navbar from '$lib/components/Navbar.svelte';
  import MobileMenu from '$lib/components/MobileMenu.svelte';
  import Footer from '$lib/components/Footer.svelte';

  let { data, children } = $props();

  onMount(() => {
    scrollStore.init();
  });

  const isAdminRoute = $derived(
    page.url.pathname === '/admin' ||
      page.url.pathname.startsWith('/admin/') ||
      page.url.pathname === '/admin-login'
  );
  const currentCanonical = $derived(canonicalUrl(page.url.pathname));
  const ogImageUrl = $derived(`${getSiteUrl()}/images/og-image.jpg`);
  const barberShopSchema = $derived(buildBarberShopSchema(data?.openingHours ?? []));

  function handleNewsletterSubmit(e: Event) {
    e.preventDefault();
  }
</script>

<svelte:head>
  {#if isAdminRoute}
    <meta name="robots" content="noindex, nofollow" />
  {:else}
    <link rel="canonical" href={currentCanonical} />
    <meta property="og:site_name" content={BUSINESS.name} />
    <meta property="og:locale" content="nl_NL" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content={currentCanonical} />
    <meta property="og:image" content={ogImageUrl} />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="Cyrus Barbershop aan de Kennedylaan 9e in Leiden" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:image" content={ogImageUrl} />
    {@html `<script type="application/ld+json">${safeJsonLd(barberShopSchema)}</script>`}
  {/if}
</svelte:head>

<GrainOverlay />
<ScrollProgress />
<Toast />

{#if $showGlobalNav}
  <Navbar />
  <MobileMenu />
  <main>
    {@render children()}
  </main>
{:else}
  {@render children()}
{/if}

{#if $showGlobalFooter}
  <Footer
    onNewsletterSubmit={handleNewsletterSubmit}
    openingHours={data?.openingHours ?? []}
    closures={data?.closures ?? []}
  />
{/if}
