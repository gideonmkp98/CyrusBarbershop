import test from 'node:test';
import assert from 'node:assert/strict';
import { shopClosureCreateSchema, shopClosureUpdateSchema } from './validation';

test('shopClosureCreateSchema defaults showReason to false and accepts true', () => {
  const withoutFlag = shopClosureCreateSchema.safeParse({
    startDate: '2026-12-25',
    endDate: '2026-12-25',
    reason: 'Kerst'
  });
  assert.equal(withoutFlag.success, true);
  if (withoutFlag.success) {
    assert.equal(withoutFlag.data.showReason, false);
  }

  const withFlag = shopClosureCreateSchema.safeParse({
    startDate: '2026-12-25',
    endDate: '2026-12-26',
    reason: 'Kerstvakantie',
    showReason: true
  });
  assert.equal(withFlag.success, true);
  if (withFlag.success) {
    assert.equal(withFlag.data.showReason, true);
  }
});

test('shopClosureCreateSchema rejects multi-day partial hours with Afwijkende openingstijden message', () => {
  const result = shopClosureCreateSchema.safeParse({
    startDate: '2026-12-24',
    endDate: '2026-12-25',
    startTime: '12:00',
    endTime: '17:00'
  });
  assert.equal(result.success, false);
  if (!result.success) {
    assert.equal(
      result.error.issues[0]?.message,
      'Afwijkende openingstijden met uren kunnen alleen voor één dag worden ingesteld'
    );
  }
});

test('shopClosureUpdateSchema validates id and showReason', () => {
  const valid = shopClosureUpdateSchema.safeParse({ id: 5, showReason: true });
  assert.equal(valid.success, true);

  const invalidId = shopClosureUpdateSchema.safeParse({ id: 0, showReason: true });
  assert.equal(invalidId.success, false);

  const missingBoolean = shopClosureUpdateSchema.safeParse({ id: 5 });
  assert.equal(missingBoolean.success, false);
});
