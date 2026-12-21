<script lang="ts">
  import { reveal } from '$lib/actions/reveal';

  interface Props {
    currentStep: number;
    totalSteps?: number;
  }

  let { currentStep, totalSteps = 4 }: Props = $props();

  const steps = $derived(Array.from({ length: totalSteps }, (_, i) => i + 1));
</script>

<div use:reveal={{ delay: 3 }} class="flex items-center gap-2 sm:gap-6 mb-8 sm:mb-12">
  {#each steps as step, i}
    {#if i > 0}
      <div class="h-px bg-bone-muted/20 flex-grow"></div>
    {/if}
    <div
      class="step-num shrink-0"
      class:active={currentStep === step}
      class:completed={currentStep > step}
      class:upcoming={currentStep < step}
    >
      {String(step).padStart(2, '0')}
    </div>
  {/each}
</div>