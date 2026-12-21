import { BUSINESS, canonicalUrl, getSiteUrl } from '$lib/seo';
import { getActiveServices, getOpeningHoursAndClosures } from '$lib/server/shop-info';
import type { RequestHandler } from './$types';

const DAY_NAMES = ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'];

function formatPriceEur(price: string | number): string {
  const num = Number(price);
  if (!Number.isFinite(num)) return `€${price}`;
  return num % 1 === 0 ? `€${num.toFixed(0)}` : `€${num.toFixed(2).replace('.', ',')}`;
}

export const GET: RequestHandler = async () => {
  const siteUrl = getSiteUrl();

  let services: Awaited<ReturnType<typeof getActiveServices>> = [];
  let hours: Awaited<ReturnType<typeof getOpeningHoursAndClosures>>['hours'] = [];
  let closures: Awaited<ReturnType<typeof getOpeningHoursAndClosures>>['closures'] = [];

  try {
    const [svcResult, hoursResult] = await Promise.all([
      getActiveServices(),
      getOpeningHoursAndClosures()
    ]);
    services = svcResult;
    hours = hoursResult.hours;
    closures = hoursResult.closures;
  } catch (err) {
    console.warn('[llms.txt] Failed to load live DB data, falling back to static info:', err);
  }

  const lines: string[] = [
    `# ${BUSINESS.name}`,
    '',
    `> ${BUSINESS.name} is een moderne, ambachtelijke barbershop en herenkapper in ${BUSINESS.city} (${BUSINESS.street}, ${BUSINESS.postalCode} ${BUSINESS.city}). Wij zijn gespecialiseerd in herenknippen, skin fades, klassieke coupes, baardverzorging en warme scheerbeurten met handdoekservice.`,
    '',
    '## Locatie & Contact',
    `- Naam: ${BUSINESS.name}`,
    `- Adres: ${BUSINESS.street}, ${BUSINESS.postalCode} ${BUSINESS.city}, ${BUSINESS.countryName}`,
    `- Mobiel / WhatsApp: ${BUSINESS.phoneMobile} (${BUSINESS.whatsapp})`,
    `- Vast telefoonnummer: ${BUSINESS.phoneLandline}`,
    `- E-mail: ${BUSINESS.email}`,
    `- Website: ${siteUrl}/`,
    `- Online afspraak maken: ${canonicalUrl('/booking')}`,
    `- Google Maps: ${BUSINESS.mapsUrl}`,
    `- Instagram: ${BUSINESS.instagram}`,
    '',
    '## Openingstijden'
  ];

  if (hours.length > 0) {
    for (let day = 1; day <= 7; day++) {
      const label = DAY_NAMES[day - 1];
      const match = hours.find((h) => h.dayOfWeek === day && h.isActive);
      if (match) {
        lines.push(`- ${label}: ${match.openTime.slice(0, 5)} – ${match.closeTime.slice(0, 5)} uur`);
      } else {
        lines.push(`- ${label}: Gesloten`);
      }
    }
  } else {
    lines.push(`- Actuele openingstijden zijn te vinden op ${canonicalUrl('/contact')}`);
  }

  if (closures.length > 0) {
    lines.push('', '### Afwijkende openingstijden');
    for (const closure of closures) {
      const dateRange =
        closure.startDate === closure.endDate
          ? closure.startDate
          : `${closure.startDate} t/m ${closure.endDate}`;
      const timeRange =
        closure.startTime && closure.endTime
          ? `${closure.startTime.slice(0, 5)} – ${closure.endTime.slice(0, 5)}`
          : 'Hele dag gesloten';
      const reason = closure.reason ? ` (${closure.reason})` : '';
      lines.push(`- ${dateRange}: ${timeRange}${reason}`);
    }
  }

  lines.push('', '## Behandelingen & Prijzen');

  if (services.length > 0) {
    const groups: { title: string; items: typeof services }[] = [
      { title: 'Haarwerk', items: services.filter((s) => s.category === 'hair' && !s.isSignature) },
      { title: 'Baardverzorging', items: services.filter((s) => s.category === 'beard' && !s.isSignature) },
      { title: 'Compleet Pakket', items: services.filter((s) => s.isSignature) },
      { title: "Extra's (los bij te boeken)", items: services.filter((s) => s.category === 'extra' && !s.isSignature) }
    ];

    for (const group of groups) {
      if (group.items.length === 0) continue;
      lines.push('', `### ${group.title}`);
      for (const s of group.items) {
        const desc = s.description ? ` — ${s.description}` : '';
        lines.push(`- ${s.name}: ${formatPriceEur(s.price)} (${s.duration} min)${desc}`);
      }
    }
  } else {
    lines.push(`- Bekijk alle actuele behandelingen en prijzen op ${canonicalUrl('/services')}`);
  }

  lines.push(
    '',
    '## Online Afspraak Maken & Beleid',
    `- Online reserveren: ${canonicalUrl('/booking')} (maximaal 10 weken vooruit, keuze uit favoriete barber of 'geen voorkeur').`,
    '- Walk-in: Binnenlopen is welkom op basis van beschikbaarheid, maar een afspraak garandeert een plek.',
    '- Annuleren of wijzigen: Minimaal 24 uur van tevoren telefonisch, via WhatsApp of per e-mail.',
    '- Betaling: Na afloop van de behandeling in de barbershop (inclusief btw).',
    '',
    '## Pagina\'s',
    `- [Home](${canonicalUrl('/')}): Overzicht van Cyrus Barbershop in Leiden, diensten en directe afspraakmogelijkheid.`,
    `- [Behandelingen & Prijzen](${canonicalUrl('/services')}): Volledig overzicht van knipbeurten, skin fades, baardverzorging, warme scheerbeurt en extra's.`,
    `- [Online Afspraak Maken](${canonicalUrl('/booking')}): Boek in 4 stappen een afspraak bij jouw voorkeursbarber.`,
    `- [Over Cyrus Barbershop](${canonicalUrl('/about')}): Het verhaal achter Cyrus Barbershop in Leiden en impressie van de zaak.`,
    `- [Contact & Openingstijden](${canonicalUrl('/contact')}): Adres in Leiden, telefoonnummers, WhatsApp, openingstijden en contactformulier.`,
    `- [Privacyverklaring](${canonicalUrl('/privacy')}): Informatie over gegevensverwerking volgens de AVG.`,
    `- [Algemene Voorwaarden](${canonicalUrl('/voorwaarden')}): Voorwaarden voor afspraken, annuleren en betaling.`
  );

  return new Response(`${lines.join('\n')}\n`, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    }
  });
};
