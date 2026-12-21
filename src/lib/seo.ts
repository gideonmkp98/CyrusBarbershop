import { env } from '$env/dynamic/public';

export interface OpeningHourRow {
  id: number;
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isActive: boolean;
}

export interface ShopClosureRow {
  id: number;
  startDate: string;
  endDate: string;
  startTime: string | null;
  endTime: string | null;
  reason: string | null;
}

export interface ServiceSeoItem {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  price: string;
  duration: number;
  category: string;
  isSignature: boolean;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export const BUSINESS = {
  name: 'Cyrus Barbershop',
  legalName: 'Cyrus Barbershop',
  street: 'Kennedylaan 9e',
  postalCode: '2324 ER',
  city: 'Leiden',
  countryCode: 'NL',
  countryName: 'Nederland',
  phoneMobile: '06 29 23 10 30',
  phoneMobileE164: '+31629231030',
  phoneLandline: '071 240 07 07',
  phoneLandlineE164: '+31712400707',
  email: 'info@cyrusbarbershop.nl',
  whatsapp: 'https://wa.me/31629231030',
  instagram: 'https://www.instagram.com/cyrusbarbershop/',
  mapsUrl:
    'https://www.google.com/maps/search/?api=1&query=Cyrus+Barbershop+Kennedylaan+9e+2324+ER+Leiden',
  foundingDate: '2025',
  priceRange: '€€',
  areaServed: 'Leiden',
  defaultSiteUrl: 'https://cyrusbarbershop.nl'
} as const;

const DAY_OF_WEEK_SCHEMA: Record<number, string> = {
  1: 'https://schema.org/Monday',
  2: 'https://schema.org/Tuesday',
  3: 'https://schema.org/Wednesday',
  4: 'https://schema.org/Thursday',
  5: 'https://schema.org/Friday',
  6: 'https://schema.org/Saturday',
  7: 'https://schema.org/Sunday'
};

export function getSiteUrl(): string {
  const raw = env.PUBLIC_SITE_URL?.trim();
  if (!raw) return BUSINESS.defaultSiteUrl;
  try {
    return new URL(raw).origin.replace(/\/+$/, '');
  } catch {
    return BUSINESS.defaultSiteUrl;
  }
}

export function canonicalUrl(pathname: string): string {
  const base = getSiteUrl();
  if (!pathname || pathname === '/') return `${base}/`;
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${base}${cleanPath.replace(/\/+$/, '')}`;
}

export function safeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function formatSchemaTime(value: string): string {
  return value.split(':').slice(0, 2).join(':');
}

export function buildBarberShopSchema(openingHours: OpeningHourRow[] = []) {
  const siteUrl = getSiteUrl();

  const openingHoursSpecification = openingHours
    .filter((row) => row.isActive && DAY_OF_WEEK_SCHEMA[row.dayOfWeek])
    .map((row) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: DAY_OF_WEEK_SCHEMA[row.dayOfWeek],
      opens: formatSchemaTime(row.openTime),
      closes: formatSchemaTime(row.closeTime)
    }));

  return {
    '@context': 'https://schema.org',
    '@type': 'BarberShop',
    '@id': `${siteUrl}/#barbershop`,
    name: BUSINESS.name,
    description:
      'Cyrus Barbershop aan de Kennedylaan 9e in Leiden. Specialist in herenknippen, skin fades, klassieke coupes, baardverzorging en warme scheerbeurten.',
    url: `${siteUrl}/`,
    logo: `${siteUrl}/images/logo.jpeg`,
    image: [
      `${siteUrl}/images/storefrombehind.jpeg`,
      `${siteUrl}/images/storefromdesk.jpeg`,
      `${siteUrl}/images/barberchair1.jpeg`,
      `${siteUrl}/images/barberchair2.jpeg`
    ],
    telephone: BUSINESS.phoneMobileE164,
    email: BUSINESS.email,
    priceRange: BUSINESS.priceRange,
    foundingDate: BUSINESS.foundingDate,
    currenciesAccepted: 'EUR',
    paymentAccepted: 'Pin, Contant',
    address: {
      '@type': 'PostalAddress',
      streetAddress: BUSINESS.street,
      postalCode: BUSINESS.postalCode,
      addressLocality: BUSINESS.city,
      addressRegion: 'Zuid-Holland',
      addressCountry: BUSINESS.countryCode
    },
    areaServed: {
      '@type': 'City',
      name: BUSINESS.areaServed
    },
    hasMap: BUSINESS.mapsUrl,
    sameAs: [BUSINESS.instagram],
    contactPoint: [
      {
        '@type': 'ContactPoint',
        telephone: BUSINESS.phoneMobileE164,
        contactType: 'customer service',
        areaServed: BUSINESS.countryCode,
        availableLanguage: ['nl', 'en']
      },
      {
        '@type': 'ContactPoint',
        telephone: BUSINESS.phoneLandlineE164,
        contactType: 'customer service',
        areaServed: BUSINESS.countryCode,
        availableLanguage: ['nl', 'en']
      }
    ],
    ...(openingHoursSpecification.length > 0 ? { openingHoursSpecification } : {}),
    potentialAction: {
      '@type': 'ReserveAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${siteUrl}/booking`,
        actionPlatform: [
          'http://schema.org/DesktopWebPlatform',
          'http://schema.org/MobileWebPlatform'
        ]
      },
      result: {
        '@type': 'Reservation',
        name: 'Afspraak bij Cyrus Barbershop Leiden'
      }
    }
  };
}

export function buildServicesSchema(services: ServiceSeoItem[]) {
  const siteUrl = getSiteUrl();

  return {
    '@context': 'https://schema.org',
    '@type': 'OfferCatalog',
    name: 'Behandelingen & Prijzen — Cyrus Barbershop Leiden',
    url: `${siteUrl}/services`,
    provider: {
      '@id': `${siteUrl}/#barbershop`
    },
    itemListElement: services.map((service, index) => ({
      '@type': 'Offer',
      position: index + 1,
      priceCurrency: 'EUR',
      price: Number(service.price).toFixed(2),
      url: `${siteUrl}/booking`,
      availability: 'https://schema.org/InStock',
      itemOffered: {
        '@type': 'Service',
        name: service.name,
        ...(service.description ? { description: service.description } : {}),
        provider: {
          '@id': `${siteUrl}/#barbershop`
        }
      }
    }))
  };
}

export function buildBreadcrumbSchema(items: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: canonicalUrl(item.path)
    }))
  };
}

export function buildFaqSchema(faqs: FaqItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer
      }
    }))
  };
}
