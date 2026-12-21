<script lang="ts">
  import { buildBreadcrumbSchema, safeJsonLd } from '$lib/seo';

  const updatedAt = '8 september 2026';
  const pageTitle = 'Privacyverklaring | Cyrus Barbershop Leiden';
  const pageDescription =
    'Privacyverklaring van Cyrus Barbershop in Leiden: welke gegevens wij verwerken, waarom, hoe lang wij ze bewaren en welke rechten je hebt.';
  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Privacyverklaring', path: '/privacy' }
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
    <h1 class="font-display text-heading text-bone mb-6 break-words">Privacyverklaring</h1>
    <p class="font-body text-body text-bone-muted leading-relaxed mb-10">
      Cyrus Barbershop gaat zorgvuldig om met persoonsgegevens. In deze privacyverklaring leggen wij uit welke gegevens wij verwerken via onze website, het online boeken en het contactformulier.
    </p>

    <div class="space-y-10 font-body text-body text-bone-muted leading-relaxed">
      <section>
        <h2 class="font-display text-subheading text-bone mb-3">1. Wie is verantwoordelijk?</h2>
        <p>
          Cyrus Barbershop is verantwoordelijk voor de verwerking van persoonsgegevens via deze website en onze dienstverlening.
        </p>
        <p class="mt-3">
          Adres: Kennedylaan 9e, 2324 ER Leiden<br />
          E-mail: <a class="text-gold-500 hover:text-gold-400" href="mailto:info@cyrusbarbershop.nl">info@cyrusbarbershop.nl</a><br />
          Telefoon: <a class="text-gold-500 hover:text-gold-400" href="tel:+31629231030">06 2923 1030</a>
        </p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">2. Welke gegevens verwerken wij?</h2>
        <p>Bij het maken van een afspraak verwerken wij je naam, e-mailadres, telefoonnummer, gekozen behandeling, eventuele extra behandeling, gewenste barber, datum, tijd en eventuele opmerking die je zelf invult.</p>
        <p class="mt-3">Bij het contactformulier verwerken wij je naam, e-mailadres en bericht. Contactberichten worden per e-mail doorgestuurd en niet als apart bericht in de website-database opgeslagen.</p>
        <p class="mt-3">Voor beveiliging en misbruikpreventie kunnen wij technische gegevens verwerken, zoals IP-adres, tijdstip van verzoeken en foutmeldingen. Deze gegevens gebruiken wij bijvoorbeeld voor rate limiting en spamdetectie.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">3. Waarom verwerken wij deze gegevens?</h2>
        <ul class="list-disc pl-5 space-y-2">
          <li>Afspraken plannen, bevestigen, wijzigen en beheren.</li>
          <li>Je kunnen bereiken over je afspraak of vraag.</li>
          <li>De juiste barber, behandeling, duur en prijs kunnen vastleggen.</li>
          <li>Misbruik, spam en dubbele boekingen voorkomen.</li>
          <li>Onze administratie en dienstverlening kunnen uitvoeren.</li>
        </ul>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">4. Grondslagen onder de AVG</h2>
        <p>Voor afspraken verwerken wij gegevens omdat dit nodig is om de afspraak en behandeling uit te voeren. Voor contactverzoeken gebruiken wij je gegevens om te reageren op jouw verzoek.</p>
        <p class="mt-3">Voor beveiliging, spambeperking, beheer van de website en interne planning gebruiken wij gegevens op basis van ons gerechtvaardigd belang. Voor wettelijke administratie verwerken wij gegevens wanneer dit nodig is om aan wettelijke verplichtingen te voldoen.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">5. Hoe lang bewaren wij gegevens?</h2>
        <ul class="list-disc pl-5 space-y-2">
          <li>Afspraakgegevens bewaren wij zolang dit nodig is voor planning, klantenservice, no-show beheer en administratie. Als richtlijn hanteren wij maximaal 24 maanden na de afspraak, tenzij langere bewaring wettelijk nodig is.</li>
          <li>Contactberichten bewaren wij in de mailbox zolang nodig is om je vraag af te handelen, met als richtlijn maximaal 12 maanden.</li>
          <li>Technische logs bewaren wij niet langer dan nodig voor beveiliging en foutoplossing.</li>
        </ul>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">6. Delen met derden</h2>
        <p>Wij verkopen persoonsgegevens niet. Wij delen gegevens alleen wanneer dat nodig is voor onze dienstverlening, bijvoorbeeld met onze websitehosting, databasehosting en e-mailprovider. Deze partijen mogen gegevens alleen verwerken voor de afgesproken diensten.</p>
        <p class="mt-3">Wanneer later Google Analytics of vergelijkbare analytics wordt ingeschakeld, passen wij deze privacyverklaring en waar nodig de cookie-instellingen aan.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">7. Cookies en vergelijkbare technieken</h2>
        <p>De website gebruikt alleen functionele technieken die nodig zijn om de website goed te laten werken. Op dit moment gebruiken wij geen marketingcookies via de website.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">8. Beveiliging</h2>
        <p>Wij nemen passende maatregelen om persoonsgegevens te beschermen. Openbare formulieren hebben controles tegen spam en overmatig gebruik, en toegang tot gegevens is beperkt tot wie dit nodig heeft voor de dienstverlening.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">9. Jouw rechten</h2>
        <p>Je hebt het recht om je persoonsgegevens in te zien, te laten corrigeren, te laten verwijderen, de verwerking te beperken, bezwaar te maken en gegevens over te laten dragen wanneer dat van toepassing is.</p>
        <p class="mt-3">Stuur je verzoek naar <a class="text-gold-500 hover:text-gold-400" href="mailto:info@cyrusbarbershop.nl">info@cyrusbarbershop.nl</a>. Wij kunnen vragen om informatie waarmee wij kunnen controleren dat het verzoek echt van jou komt.</p>
      </section>

      <section>
        <h2 class="font-display text-subheading text-bone mb-3">10. Klacht indienen</h2>
        <p>Ben je niet tevreden over hoe wij met je gegevens omgaan, neem dan contact met ons op. Dan zoeken we samen naar een passende oplossing.</p>
      </section>
    </div>
  </div>
</section>
