import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOTO_BUCKET, buildFotoPath } from '../js/fotoPath.js';

test('FOTO_BUCKET é o bucket privado de fotos', () => {
  assert.equal(FOTO_BUCKET, 'produto-fotos');
});

test('buildFotoPath monta <user>/<upload>/<lado>.jpg', () => {
  assert.equal(buildFotoPath('u1', 'abc', 'frente'), 'u1/abc/frente.jpg');
  assert.equal(buildFotoPath('u1', 'abc', 'verso'), 'u1/abc/verso.jpg');
});
