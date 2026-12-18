import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildUserContent, RequestError } from '../js/analyzeRequest.js';

const img = (lado, len = 10) => ({ imageBase64: 'a'.repeat(len), mediaType: 'image/jpeg', lado });

test('uma foto: rótulo, imagem e texto final', () => {
  const c = buildUserContent([img('frente')]);
  assert.equal(c.length, 3);
  assert.deepEqual(c[0], { type: 'text', text: 'Foto da frente:' });
  assert.equal(c[1].type, 'image');
  assert.deepEqual(c[1].source, { type: 'base64', media_type: 'image/jpeg', data: 'a'.repeat(10) });
  assert.deepEqual(c[2], { type: 'text', text: 'Analise as fotos deste produto de estoque.' });
});

test('duas fotos saem em ordem frente→verso mesmo se enviadas invertidas', () => {
  const c = buildUserContent([img('verso'), img('frente')]);
  assert.equal(c.length, 5);
  assert.equal(c[0].text, 'Foto da frente:');
  assert.equal(c[2].text, 'Foto do verso:');
});

test('só verso → 400 mencionando frente', () => {
  assert.throws(() => buildUserContent([img('verso')]), (e) => e.status === 400 && /frente/.test(e.message));
});

test('lado repetido, >2 fotos, não-array e mediaType inválido → 400', () => {
  assert.throws(() => buildUserContent([img('frente'), img('frente')]), (e) => e.status === 400);
  assert.throws(() => buildUserContent([img('frente'), img('verso'), img('verso')]), (e) => e.status === 400);
  assert.throws(() => buildUserContent(undefined), (e) => e.status === 400);
  assert.throws(() => buildUserContent([{ ...img('frente'), mediaType: 'image/gif' }]), (e) => e.status === 400);
});

test('lado inválido, imageBase64 ausente e array vazio → 400', () => {
  assert.throws(() => buildUserContent([img('lateral')]), (e) => e.status === 400);
  assert.throws(() => buildUserContent([{ mediaType: 'image/jpeg', lado: 'frente' }]), (e) => e.status === 400);
  assert.throws(() => buildUserContent([]), (e) => e.status === 400);
});

test('soma de base64 acima de 4.000.000 → 413', () => {
  assert.throws(() => buildUserContent([img('frente', 2_500_000), img('verso', 2_500_000)]), (e) => e.status === 413);
});

test('soma de base64 exatamente no limite é aceita', () => {
  const c = buildUserContent([img('frente', 2_000_000), img('verso', 2_000_000)]);
  assert.equal(c.length, 5);
});

test('erros são instâncias de RequestError', () => {
  assert.throws(() => buildUserContent(undefined), (e) => e instanceof RequestError && e instanceof Error);
});
