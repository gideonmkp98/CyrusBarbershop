<script lang="ts">
  import { buildBreadcrumbSchema, safeJsonLd } from '$lib/seo';

  const updatedAt = '8 september 2026';
  const pageTitle = 'Algemene Voorwaarden | Cyrus Barbershop Leiden';
  const pageDescription =
    'Algemene voorwaarden van Cyrus Barbershop in Leiden voor afspraken, annuleren, no-shows, prijzen en behandelingen.';
  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Algemene voorwaarden', path: '/voorwaarden' }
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

<section class="pt-32 pb-20 bg-surface min-h-screen">
  <div class="max-w-[900px] mx-auto px-6 md:px-8">
    <p class="font-body text-label text-gold-500 mb-4">Laatst bijgewerkt: {updatedAt}</p>
    <h1 class="font-display text-heading text-bone mb-6 break-words">Algemene Voorwaarden</h1>
    <p class="font-body text-body text-bone-muted leading-relaxed mb-10">
      Deze voorwaarden gelden voor afspraken, behandelingen en contact via Cyrus Barbershop. Door een afspraak te maken ga je akkoord met deze voorwaarden.
    </p>

    <div class="space-y-10 font-body text-body text-bone-muted leading-relaxed">
      <section>
        <h2 class="font-display text-subheading text-bone mb-3">1. Afspraken maken</h2>
        <p>Je kunt een afspraak maken via de website, telefonisch, via WhatsApp of in de barbershop. Online boeken kan maximaal 10 weken vooruit.</p>
        <p class="mt-3">Bij het boeken kies je een behandeling, datum, tijd en eventueel een specifieke barber. Na het boeken ontvang je, wanneer het e-mailadres klopt en de mail technisch kan worden verzonden, een bevestiging per e-mail.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">2. Op tijd komen</h2>
        <p>Kom op tijd voor je afspraak. Ben je te laat, dan kan de behandeling korter worden uitgevoerd of kan de afspraak worden geannuleerd wanneer er onvoldoende tijd overblijft voor een goede behandeling.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">3. Annuleren of wijzigen</h2>
        <p>Wil je een afspraak annuleren of wijzigen, doe dit dan zo vroeg mogelijk telefonisch, via WhatsApp of per e-mail. Zo kan het tijdslot nog aan iemand anders worden aangeboden.</p>
        <p class="mt-3">Als richtlijn vragen wij om minimaal 24 uur vooraf te annuleren of te wijzigen. Bij herhaald te laat annuleren of niet verschijnen kan Cyrus Barbershop toekomstige boekingen weigeren of vragen om vooraf contact op te nemen.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">4. No-show</h2>
        <p>Verschijn je niet op je afspraak zonder tijdig bericht, dan geldt dit als no-show. Cyrus Barbershop behoudt zich het recht voor om bij herhaalde no-shows toekomstige afspraken te weigeren.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">5. Prijzen en betaling</h2>
        <p>De actuele prijzen staan op de website en in de barbershop. Prijzen zijn in euro's en inclusief btw, tenzij anders vermeld.</p>
        <p class="mt-3">Betaling vindt plaats na de behandeling in de barbershop, tenzij anders afgesproken. Cyrus Barbershop mag prijzen wijzigen. Voor een reeds bevestigde afspraak geldt in principe de prijs die bij het maken van de afspraak zichtbaar was, tenzij er extra behandelingen worden toegevoegd.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">6. Behandelingen</h2>
        <p>Wij voeren behandelingen zorgvuldig en professioneel uit. Het resultaat kan verschillen per haartype, baardgroei, huid, bestaande coupe en onderhoud. Geef vooraf duidelijk aan wat je wensen zijn en meld bijzonderheden die relevant kunnen zijn voor de behandeling.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">7. Klachten</h2>
        <p>Ben je niet tevreden, meld dit dan zo snel mogelijk in de barbershop of via <a class="text-gold-500 hover:text-gold-400" href="mailto:info@cyrusbarbershop.nl">info@cyrusbarbershop.nl</a>. We zoeken dan naar een redelijke oplossing.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">8. Aansprakelijkheid</h2>
        <p>Cyrus Barbershop is niet aansprakelijk voor schade die ontstaat doordat onjuiste of onvolledige informatie is gegeven bij het maken van een afspraak of voorafgaand aan de behandeling.</p>
        <p class="mt-3">Onze aansprakelijkheid is beperkt tot directe schade en maximaal het bedrag van de betreffende behandeling, tenzij de wet anders bepaalt.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">9. Website en beschikbaarheid</h2>
        <p>Wij doen ons best om de website en online boekingsfunctie beschikbaar en actueel te houden. Toch kan het voorkomen dat informatie tijdelijk onjuist is of dat online boeken niet beschikbaar is. Neem in dat geval contact op met de barbershop.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">10. Privacy</h2>
        <p>Bij afspraken en contact verwerken wij persoonsgegevens. Hoe wij dat doen staat in onze <a class="text-gold-500 hover:text-gold-400" href="/privacy">privacyverklaring</a>.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">11. Contact</h2>
        <p>
          Cyrus Barbershop<br />
          Kennedylaan 9e, 2324 ER Leiden<br />
          <a class="text-gold-500 hover:text-gold-400" href="mailto:info@cyrusbarbershop.nl">info@cyrusbarbershop.nl</a><br />
          <a class="text-gold-500 hover:text-gold-400" href="tel:+31629231030">06 2923 1030</a>
        </p>
      </section>
    </div>
  </div>
</section>
