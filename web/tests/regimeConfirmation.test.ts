import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRegimeConfirmation } from '../server/regimeBacktest';

test('two-day confirmation accepts a change only on its second occurrence', () => {
  assert.deepEqual(
    applyRegimeConfirmation(['A', 'B', 'B', 'A', 'A'], 2),
    ['A', 'A', 'B', 'B', 'A'],
  );
});

test('three-day confirmation accepts a change only on its third occurrence', () => {
  assert.deepEqual(
    applyRegimeConfirmation(['A', 'B', 'B', 'B', 'A', 'A', 'A'], 3),
    ['A', 'A', 'A', 'B', 'B', 'B', 'A'],
  );
});

test('an interrupted candidate does not accumulate confirmation days', () => {
  assert.deepEqual(
    applyRegimeConfirmation(['A', 'B', 'A', 'B', 'B'], 2),
    ['A', 'A', 'A', 'A', 'B'],
  );
});

test('empty labels remain empty', () => {
  assert.deepEqual(applyRegimeConfirmation([], 2), []);
});
