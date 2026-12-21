<script lang="ts">
  import { Check } from 'lucide-svelte';

  interface Props {
    show: boolean;
    onClose: () => void;
  }

  let { show, onClose } = $props<Props>();
</script>

{#if show}
  <div class="booking-success show" aria-modal="true" role="dialog">
    <div class="w-full max-w-md max-h-[90dvh] overflow-y-auto text-center p-6 sm:p-12 border border-gold-500/20 bg-surface-base">
      <div class="flex justify-center items-center text-gold-500 mb-6">
        <Check class="w-16 h-16 sm:w-24 sm:h-24" strokeWidth={1.5} />
      </div>
      <h2 class="font-display text-heading text-bone mb-4">Afspraak Bevestigd</h2>
      <p class="text-bone-warm font-body mb-8">Dank je wel. We hebben de details naar je e-mail verstuurd. We kijken ernaar uit je te zien.</p>
      <button type="button" onclick={onClose} class="btn-outline border-gold-500/40 text-gold-500 hover:bg-gold-500 hover:text-surface">Terug naar Start</button>
    </div>
  </div>
{/if}