function textoDaAnalise(valor) {
  return valor === null || valor === undefined ? '' : String(valor);
}

function estaEmBranco(valor) {
  return String(valor ?? '').trim() === '';
}

function mesclarCampo(atual, daAnalise) {
  return estaEmBranco(atual) ? textoDaAnalise(daAnalise) : atual;
}

// Aplica a análise da foto do verso sem sobrescrever o que já está preenchido no card
// (digitado pelo usuário ou vindo da análise da frente). Nunca mexe em nome/tipo.
export function mergeVersoAnalysis(current, analysis) {
  return {
    lote: mesclarCampo(current.lote, analysis.lote),
    vencimento: mesclarCampo(current.vencimento, analysis.vencimento),
    peso_volume_unidade: mesclarCampo(current.peso_volume_unidade, analysis.peso_volume_unidade),
    unidade_medida: mesclarCampo(current.unidade_medida, analysis.unidade_medida),
  };
}
