<script lang="ts">
  import { mobileMenu } from '$lib/stores/mobileMenu';

  const links = [
    { href: '/', label: 'Home' },
    { href: '/services', label: 'Behandelingen' },
    // { href: '/booking', label: 'Boeken' },
    { href: '/about', label: 'Over' },
    { href: '/contact', label: 'Contact' }
  ];
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && $mobileMenu && mobileMenu.close()} />

<div class="mobile-menu" class:open={$mobileMenu}>
  <button
    class="mobile-menu-close"
    aria-label="Menu sluiten"
    onclick={() => mobileMenu.close()}
  >
    <span></span><span></span>
  </button>
  {#each links as link}
    <a href={link.href} class="mobile-nav-link" onclick={() => mobileMenu.close()}>{link.label}</a>
  {/each}
  <a
    href="/booking"
    class="btn-primary mobile-menu-cta mt-4 text-center"
    onclick={() => mobileMenu.close()}
  >
    Maak een Afspraak
  </a>
</div>