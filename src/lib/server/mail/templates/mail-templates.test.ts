import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingConfirmationTemplate } from './bookingConfirmation';
import { bookingNotificationTemplate } from './bookingNotification';

test('bookingConfirmationTemplate renders single appointment without recurring sections', () => {
  const result = bookingConfirmationTemplate({
    clientName: 'Jan Jansen',
    serviceName: 'Fade',
    barberName: 'Daan Vermeer',
    date: '2026-12-10',
    time: '14:30',
    duration: 45,
    price: 35,
    siteUrl: 'https://cyrusbarbershop.nl',
    appointmentId: 12
  });

  assert.equal(result.subject, 'Je afspraak bij Cyrus Barbershop is bevestigd');
  assert.match(result.html, /Je afspraak is bevestigd/);
  assert.doesNotMatch(result.html, /Ingeplande datums/);
  assert.match(result.text, /Hallo Jan,/);
  assert.match(result.text, /Afspraaknummer: 12/);
});

test('bookingConfirmationTemplate renders recurring series dates and frequency in HTML and text', () => {
  const result = bookingConfirmationTemplate({
    clientName: 'Arjan Kramer',
    serviceName: 'Fade',
    barberName: 'Daan Vermeer',
    date: '2026-12-10',
    time: '10:00',
    duration: 45,
    price: 35,
    siteUrl: 'https://cyrusbarbershop.nl',
    appointmentId: 77,
    recurring: {
      frequencyLabel: 'Maandelijks',
      dates: ['2026-12-10', '2027-01-10']
    }
  });

  assert.equal(result.subject, 'Je vaste afsprakenreeks bij Cyrus Barbershop is bevestigd');
  assert.match(result.html, /Je vaste reeks is bevestigd/);
  assert.match(result.html, /Maandelijks \(2 afspraken\)/);
  assert.match(result.html, /Ingeplande datums/);
  assert.match(result.text, /10 december 2026/);
  assert.match(result.text, /10 januari 2027/);
});

test('bookingNotificationTemplate handles website source, admin source, and omits Antwoord klant CTA', () => {
  const website = bookingNotificationTemplate({
    clientName: 'Piet',
    clientEmail: 'piet@example.nl',
    serviceName: 'Fade',
    barberName: 'Daan Vermeer',
    date: '2026-12-10',
    time: '11:00',
    duration: 45,
    price: 35,
    siteUrl: 'https://cyrusbarbershop.nl',
    source: 'website'
  });
  assert.match(website.html, /Via de website/);
  assert.doesNotMatch(website.html, /Antwoord klant/);
  assert.doesNotMatch(website.html, /mailto:piet@example\.nl/);
  assert.doesNotMatch(website.text, /Reply-To is ingesteld/);

  const adminWalkIn = bookingNotificationTemplate({
    clientName: 'Walk-in Piet',
    clientEmail: null,
    serviceName: 'Fade',
    barberName: 'Daan Vermeer',
    date: '2026-12-10',
    time: '12:00',
    duration: 45,
    price: 35,
    siteUrl: 'https://cyrusbarbershop.nl',
    source: 'admin'
  });
  assert.match(adminWalkIn.html, /Via beheer \(admin\)/);
  assert.match(adminWalkIn.html, /Niet opgegeven/);
  assert.doesNotMatch(adminWalkIn.html, /Antwoord klant/);
  assert.doesNotMatch(adminWalkIn.text, /Reply-To is ingesteld/);
});

test('bookingNotificationTemplate renders recurring series details for owner', () => {
  const rec = bookingNotificationTemplate({
    clientName: 'Arjan Kramer',
    clientEmail: 'arjan@example.nl',
    serviceName: 'Fade',
    barberName: 'Daan Vermeer',
    date: '2026-12-10',
    time: '10:00',
    duration: 45,
    price: 35,
    siteUrl: 'https://cyrusbarbershop.nl',
    source: 'admin',
    recurring: {
      frequencyLabel: 'Wekelijks',
      dates: ['2026-12-10', '2026-12-17'],
      skippedCount: 1
    }
  });

  assert.equal(rec.subject, 'Nieuwe vaste reeks (2×) ingepland voor Arjan Kramer');
  assert.match(rec.html, /Nieuwe vaste reeks/);
  assert.match(rec.html, /1 overgeslagen wegens conflict/);
  assert.match(rec.text, /17 december 2026/);
});
