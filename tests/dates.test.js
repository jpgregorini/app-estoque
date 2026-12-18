import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isIsoDate, parseDataBr } from '../js/dates.js';

test('isIsoDate valida calendário real', () => {
  assert.equal(isIsoDate('2026-12-17'), true);
  assert.equal(isIsoDate('2028-02-29'), true);
  assert.equal(isIsoDate('2027-02-29'), false);
  assert.equal(isIsoDate('2026-02-30'), false);
  assert.equal(isIsoDate('17/12/2026'), false);
  assert.equal(isIsoDate(null), false);
});

test('parseDataBr converte dd/mm/aaaa em ISO', () => {
  assert.equal(parseDataBr('17/12/2026'), '2026-12-17');
  assert.equal(parseDataBr(' 5/1/2026 '), '2026-01-05');
});

test('parseDataBr rejeita inválidas', () => {
  for (const s of ['31/02/2026', '2026-12-17', 'abc', '12/2026', '']) {
    assert.equal(parseDataBr(s), null);
  }
});
