<script lang="ts">
  interface Props {
    summaryService: string;
    summaryBarber: string;
    summaryDate: string;
    summaryTime: string;
    summaryTotal: string;
    summaryDuration?: number;
    summaryAddOns?: { name: string; price: number }[];
    summaryAddOnTotal?: number;
    summaryEndTime?: string;
    canConfirm: boolean;
    onConfirm: () => void;
  }

  let { summaryService, summaryBarber, summaryDate, summaryTime, summaryTotal, summaryDuration, summaryAddOns = [], summaryAddOnTotal = 0, summaryEndTime, canConfirm, onConfirm } = $props<Props>();
</script>

<div class="lg:sticky lg:top-32 bg-surface-base p-5 sm:p-8 border border-gold-500/15">
  <h3 class="font-display text-subheading text-gold-300 mb-6 sm:mb-8 uppercase tracking-[0.15em]">Jouw afspraak</h3>
  <div class="space-y-4 sm:space-y-5 mb-8">
    <div class="flex justify-between items-start gap-4">
      <span class="font-body text-label text-bone-muted shrink-0">BEHANDELING</span>
      <span class="font-body text-body text-right min-w-0 break-words">{summaryService}</span>
    </div>
    {#if summaryAddOns && summaryAddOns.length > 0}
      <div class="flex justify-between items-start gap-4">
        <span class="font-body text-label text-bone-muted shrink-0">EXTRA'S</span>
        <span class="font-body text-body text-right min-w-0 break-words">
          {#each summaryAddOns as addon, i}
            <span class="block text-bone-warm">{addon.name} <span class="text-bone-muted whitespace-nowrap">+€{addon.price}</span></span>
          {/each}
        </span>
      </div>
    {/if}
    {#if summaryDuration}
      <div class="flex justify-between items-start gap-4">
        <span class="font-body text-label text-bone-muted shrink-0">DUUR</span>
        <span class="font-body text-body text-right min-w-0 break-words">{summaryDuration} min</span>
      </div>
    {/if}
    <div class="flex justify-between items-start gap-4">
      <span class="font-body text-label text-bone-muted shrink-0">BARBER</span>
      <span class="font-body text-body text-right min-w-0 break-words">{summaryBarber}</span>
    </div>
    <div class="flex justify-between items-start gap-4">
      <span class="font-body text-label text-bone-muted shrink-0">DATUM</span>
      <span class="font-body text-body text-right min-w-0 break-words">{summaryDate}</span>
    </div>
    <div class="flex justify-between items-start gap-4">
      <span class="font-body text-label text-bone-muted shrink-0">MOMENT</span>
      <span class="font-body text-body text-right min-w-0 break-words">{summaryTime}</span>
    </div>
    {#if summaryEndTime}
      <div class="flex justify-between items-start gap-4">
        <span class="font-body text-label text-bone-muted shrink-0">VERWACHT KLAAR</span>
        <span class="font-body text-body text-right text-gold-500 min-w-0 break-words">{summaryEndTime}</span>
      </div>
    {/if}
    <div class="border-t border-white/10 pt-5 flex justify-between items-center gap-4">
      <span class="font-body text-label text-gold-500 shrink-0">TOTAAL</span>
      <span class="font-display text-heading text-bone whitespace-nowrap">{summaryTotal}</span>
    </div>
  </div>
  <button
    class="btn-primary w-full py-4 tracking-[0.2em]"
    class:opacity-50={!canConfirm}
    class:cursor-not-allowed={!canConfirm}
    onclick={onConfirm}
    disabled={!canConfirm}
  >
    BEVESTIG AFSPRAAK
  </button>
  <p class="text-[10px] text-bone-muted mt-6 text-center leading-relaxed">
    Door te bevestigen ga je akkoord met ons annuleringsbeleid van 24 uur. Er wordt spoedig een bevestigingsmail verzonden.
  </p>
</div>