import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPhoneSearchFragment,
  escapeLikePattern,
  normalizeEmail,
  normalizePhone
} from './clients';

test('normalizeEmail trims whitespace and lowercases valid addresses', () => {
  assert.equal(normalizeEmail('  Jan.Jansen@Example.NL  '), 'jan.jansen@example.nl');
  assert.equal(normalizeEmail(''), null);
  assert.equal(normalizeEmail('   '), null);
  assert.equal(normalizeEmail(null), null);
  assert.equal(normalizeEmail(undefined), null);
});

test('normalizePhone normalizes Dutch mobile formats consistently', () => {
  assert.equal(normalizePhone('06 1234 5678'), '+31612345678');
  assert.equal(normalizePhone('06-12345678'), '+31612345678');
  assert.equal(normalizePhone('+31 6 12345678'), '+31612345678');
  assert.equal(normalizePhone('0031 6 12345678'), '+31612345678');
  assert.equal(normalizePhone('+31 (0)6 12345678'), '+31612345678');
});

test('normalizePhone handles Dutch landlines, international numbers, and invalid inputs', () => {
  assert.equal(normalizePhone('020 123 4567'), '+31201234567');
  assert.equal(normalizePhone('+49 170 1234567'), '+491701234567');
  assert.equal(normalizePhone('12345'), null);
  assert.equal(normalizePhone('   '), null);
  assert.equal(normalizePhone(null), null);
  assert.equal(normalizePhone('123456789012345678901'), null);
});

test('escapeLikePattern escapes SQL LIKE wildcards', () => {
  assert.equal(escapeLikePattern('100%_test\\ok'), '100\\%\\_test\\\\ok');
});

test('buildPhoneSearchFragment converts local prefixes for normalizedPhone matching', () => {
  assert.equal(buildPhoneSearchFragment('06 123'), '316123');
  assert.equal(buildPhoneSearchFragment('0031 612'), '31612');
  assert.equal(buildPhoneSearchFragment('+31 (0)612'), '31612');
  assert.equal(buildPhoneSearchFragment('123456'), '123456');
  assert.equal(buildPhoneSearchFragment('06'), null);
  assert.equal(buildPhoneSearchFragment('Jan'), null);
});
