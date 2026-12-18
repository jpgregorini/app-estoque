import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeVersoAnalysis } from '../js/previewMerge.js';

const vazio = { lote: '', vencimento: '', peso_volume_unidade: '', unidade_medida: '' };
const analise = { lote: 'L99', vencimento: '2026-12-31', peso_volume_unidade: 250, unidade_medida: 'ml' };

test('preenche campos em branco com a análise do verso', () => {
  assert.deepEqual(mergeVersoAnalysis(vazio, analise),
    { lote: 'L99', vencimento: '2026-12-31', peso_volume_unidade: '250', unidade_medida: 'ml' });
});

test('não sobrescreve o que o usuário já digitou', () => {
  const r = mergeVersoAnalysis({ ...vazio, lote: ' MEU-LOTE ', peso_volume_unidade: '500' }, analise);
  assert.equal(r.lote, ' MEU-LOTE ');
  assert.equal(r.peso_volume_unidade, '500');
  assert.equal(r.vencimento, '2026-12-31');
});

test('análise com nulls deixa em branco', () => {
  const r = mergeVersoAnalysis(vazio, { lote: null, vencimento: null, peso_volume_unidade: null, unidade_medida: null });
  assert.deepEqual(r, vazio);
});
