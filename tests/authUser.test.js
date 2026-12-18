import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nomeResponsavel } from '../js/authUser.js';

test('usa full_name, depois name, depois email, depois fallback', () => {
  assert.equal(nomeResponsavel({ user_metadata: { full_name: ' Ana Souza ' }, email: 'a@x.com' }), 'Ana Souza');
  assert.equal(nomeResponsavel({ user_metadata: { name: 'Ana' }, email: 'a@x.com' }), 'Ana');
  assert.equal(nomeResponsavel({ user_metadata: {}, email: 'a@x.com' }), 'a@x.com');
  assert.equal(nomeResponsavel({}), 'Sem nome');
});

test('ignora valores vazios, só com espaços ou não-string', () => {
  assert.equal(nomeResponsavel({ user_metadata: { full_name: '   ', name: 'Ana' }, email: 'a@x.com' }), 'Ana');
  assert.equal(nomeResponsavel({ user_metadata: { full_name: '', name: '  ' }, email: ' a@x.com ' }), 'a@x.com');
  assert.equal(nomeResponsavel({ user_metadata: { full_name: 42, name: null }, email: undefined }), 'Sem nome');
});

test('tolera usuário nulo ou indefinido', () => {
  assert.equal(nomeResponsavel(null), 'Sem nome');
  assert.equal(nomeResponsavel(undefined), 'Sem nome');
});
