import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLIENTS_PAGE_SIZE_OPTIONS,
  DEFAULT_CLIENTS_PAGE_SIZE,
  getPageRange,
  getPaginationItems,
  parseClientsPageSize,
  parsePositivePage
} from './pagination';

test('parseClientsPageSize accepts valid options and falls back to default 25', () => {
  assert.deepEqual([...CLIENTS_PAGE_SIZE_OPTIONS], [25, 50, 100]);
  assert.equal(DEFAULT_CLIENTS_PAGE_SIZE, 25);

  assert.equal(parseClientsPageSize(25), 25);
  assert.equal(parseClientsPageSize(50), 50);
  assert.equal(parseClientsPageSize(100), 100);
  assert.equal(parseClientsPageSize('25'), 25);
  assert.equal(parseClientsPageSize(' 50 '), 50);
  assert.equal(parseClientsPageSize('100'), 100);

  assert.equal(parseClientsPageSize(10), 25);
  assert.equal(parseClientsPageSize('999'), 25);
  assert.equal(parseClientsPageSize('abc'), 25);
  assert.equal(parseClientsPageSize(''), 25);
  assert.equal(parseClientsPageSize(null), 25);
  assert.equal(parseClientsPageSize(undefined), 25);
});

test('parsePositivePage parses positive integers and defaults invalid values to 1', () => {
  assert.equal(parsePositivePage(1), 1);
  assert.equal(parsePositivePage(3), 3);
  assert.equal(parsePositivePage('3'), 3);
  assert.equal(parsePositivePage(' 12 '), 12);

  assert.equal(parsePositivePage(0), 1);
  assert.equal(parsePositivePage(-2), 1);
  assert.equal(parsePositivePage('0'), 1);
  assert.equal(parsePositivePage('-2'), 1);
  assert.equal(parsePositivePage('abc'), 1);
  assert.equal(parsePositivePage('2.5'), 1);
  assert.equal(parsePositivePage(null), 1);
  assert.equal(parsePositivePage(undefined), 1);
});

test('getPaginationItems produces compact ranges with single-page gap fill and ellipsis', () => {
  assert.deepEqual(getPaginationItems(1, 1), []);
  assert.deepEqual(getPaginationItems(1, 2), [1, 2]);
  assert.deepEqual(getPaginationItems(2, 2), [1, 2]);

  assert.deepEqual(getPaginationItems(1, 5), [1, 2, 'ellipsis', 5]);
  assert.deepEqual(getPaginationItems(3, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(getPaginationItems(5, 5), [1, 'ellipsis', 4, 5]);

  assert.deepEqual(getPaginationItems(1, 7), [1, 2, 'ellipsis', 7]);
  assert.deepEqual(getPaginationItems(4, 7), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(getPaginationItems(7, 7), [1, 'ellipsis', 6, 7]);

  assert.deepEqual(getPaginationItems(1, 10), [1, 2, 'ellipsis', 10]);
  assert.deepEqual(getPaginationItems(3, 10), [1, 2, 3, 4, 'ellipsis', 10]);
  assert.deepEqual(getPaginationItems(5, 10), [1, 'ellipsis', 4, 5, 6, 'ellipsis', 10]);
  assert.deepEqual(getPaginationItems(8, 10), [1, 'ellipsis', 7, 8, 9, 10]);
  assert.deepEqual(getPaginationItems(10, 10), [1, 'ellipsis', 9, 10]);
});

test('getPageRange computes item start, end, and totalPages accurately', () => {
  assert.deepEqual(getPageRange(1, 25, 0), { start: 0, end: 0, totalPages: 1 });
  assert.deepEqual(getPageRange(1, 25, 60), { start: 1, end: 25, totalPages: 3 });
  assert.deepEqual(getPageRange(2, 25, 60), { start: 26, end: 50, totalPages: 3 });
  assert.deepEqual(getPageRange(3, 25, 60), { start: 51, end: 60, totalPages: 3 });
});
