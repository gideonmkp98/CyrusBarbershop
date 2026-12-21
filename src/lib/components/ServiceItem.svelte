<script lang="ts">
  import { reveal, type RevealOptions } from '$lib/actions/reveal';

  interface Props {
    name: string;
    price: number;
    duration?: number;
    description?: string;
    selected?: boolean;
    revealOpts?: RevealOptions;
    signature?: boolean;
    headingTag?: 'h3' | 'h4';
    onclick?: () => void;
  }

  let {
    name,
    price,
    duration,
    description = undefined,
    selected = false,
    revealOpts = undefined,
    signature = false,
    headingTag = 'h3',
    onclick = undefined
  }: Props = $props();
</script>

{#if onclick}
  <button
    use:reveal={revealOpts || {}}
    class="service-item p-4 sm:p-6 cursor-pointer group {signature ? 'bg-gold-500/5' : ''} text-left w-full bg-transparent border-0"
    class:selected
    onclick={onclick}
  >
    <div class="flex items-center justify-between mb-2">
      <div class="flex-1 min-w-0">
        <div class="flex items-baseline justify-between gap-3">
          <svelte:element this={headingTag} class="font-display text-subheading text-bone group-hover:text-gold-400 transition-colors min-w-0">{name}</svelte:element>
          <div class="leader hidden sm:block"></div>
          <span class="font-display text-subheading text-gold-500 shrink-0 whitespace-nowrap">€{price}</span>
        </div>
        {#if duration}
          <p class="text-bone-muted text-xs mt-1">{duration} min</p>
        {/if}
        {#if description}
          <p class="text-bone-warm text-sm max-w-lg mt-1">{description}</p>
        {/if}
      </div>
      <span class="text-bone-muted/40 text-xl ml-3 sm:ml-4 shrink-0">{selected ? '●' : '○'}</span>
    </div>
  </button>
{:else}
  <div
    use:reveal={revealOpts || {}}
    class="service-item p-4 sm:p-6 cursor-pointer group {signature ? 'bg-gold-500/5' : ''}"
    class:selected
  >
    <div class="flex items-center justify-between mb-2">
      <div class="flex-1 min-w-0">
        <div class="flex items-baseline justify-between gap-3">
          <svelte:element this={headingTag} class="font-display text-subheading text-bone group-hover:text-gold-400 transition-colors min-w-0">{name}</svelte:element>
          <div class="leader hidden sm:block"></div>
          <span class="font-display text-subheading text-gold-500 shrink-0 whitespace-nowrap">€{price}</span>
        </div>
        {#if duration}
          <p class="text-bone-muted text-xs mt-1">{duration} min</p>
        {/if}
      </div>
    </div>
    {#if description}
      <p class="text-bone-warm text-sm max-w-lg">{description}</p>
    {/if}
  </div>
{/if}
