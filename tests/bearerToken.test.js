import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractBearerToken } from '../js/bearerToken.js';

test('extrai token de header Bearer', () => {
  assert.equal(extractBearerToken('Bearer abc'), 'abc');
  assert.equal(extractBearerToken('bearer abc'), 'abc');
});

test('retorna null para header ausente ou não-Bearer', () => {
  for (const h of [undefined, '', 'Basic x', 'Bearer ']) assert.equal(extractBearerToken(h), null);
});
