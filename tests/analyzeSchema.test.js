import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAnalyzeResponse } from '../js/analyzeSchema.js';

test('parseia resposta JSON válida', () => {
  const result = parseAnalyzeResponse('{"nome_produto": "REDBULL LATA 250ML", "tipo": "resfriado"}');
  assert.deepEqual(result, {
    nome_produto: 'REDBULL LATA 250ML',
    tipo: 'resfriado',
    peso_volume_unidade: null,
    unidade_medida: null,
    lote: null,
    vencimento: null,
  });
});

test('remove cercas de markdown antes de parsear', () => {
  const result = parseAnalyzeResponse('```json\n{"nome_produto": "ACAI POLPA 1KG", "tipo": "congelado"}\n```');
  assert.deepEqual(result, {
    nome_produto: 'ACAI POLPA 1KG',
    tipo: 'congelado',
    peso_volume_unidade: null,
    unidade_medida: null,
    lote: null,
    vencimento: null,
  });
});

test('lança erro em JSON inválido', () => {
  assert.throws(() => parseAnalyzeResponse('não é json'), /JSON válido/);
});

test('lança erro quando falta nome_produto', () => {
  assert.throws(() => parseAnalyzeResponse('{"tipo": "seco"}'), /nome_produto/);
});

test('lança erro quando tipo é inválido', () => {
  assert.throws(() => parseAnalyzeResponse('{"nome_produto": "X", "tipo": "quente"}'), /tipo/);
});

test('parseia peso_volume_unidade e unidade_medida quando presentes', () => {
  const result = parseAnalyzeResponse(
    '{"nome_produto": "REDBULL LATA 250ML", "tipo": "resfriado", "peso_volume_unidade": 250, "unidade_medida": "ml"}'
  );
  assert.deepEqual(result, {
    nome_produto: 'REDBULL LATA 250ML',
    tipo: 'resfriado',
    peso_volume_unidade: 250,
    unidade_medida: 'ml',
    lote: null,
    vencimento: null,
  });
});

test('lança erro quando unidade_medida é inválida', () => {
  assert.throws(
    () => parseAnalyzeResponse('{"nome_produto": "X", "tipo": "seco", "peso_volume_unidade": 5, "unidade_medida": "litro"}'),
    /unidade_medida/
  );
});

test('parseia lote e vencimento quando presentes', () => {
  const r = parseAnalyzeResponse('{"nome_produto":"X","tipo":"seco","lote":" L2345 ","vencimento":"2026-12-31"}');
  assert.equal(r.lote, 'L2345');
  assert.equal(r.vencimento, '2026-12-31');
});

test('vencimento em formato inválido vira null sem falhar a análise', () => {
  for (const v of ['12/2026', 'N/A', 20261231, '2026-02-30']) {
    const r = parseAnalyzeResponse(JSON.stringify({ nome_produto: 'X', tipo: 'seco', vencimento: v }));
    assert.equal(r.vencimento, null);
  }
});

test('lote numérico vira string; vazio/objeto vira null', () => {
  const base = { nome_produto: 'X', tipo: 'seco' };
  assert.equal(parseAnalyzeResponse(JSON.stringify({ ...base, lote: 1234 })).lote, '1234');
  assert.equal(parseAnalyzeResponse(JSON.stringify({ ...base, lote: '  ' })).lote, null);
  assert.equal(parseAnalyzeResponse(JSON.stringify({ ...base, lote: {} })).lote, null);
});
