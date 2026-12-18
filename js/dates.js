const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const BR_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

function ehDataReal(ano, mes, dia) {
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

export function isIsoDate(str) {
  if (typeof str !== 'string') {
    return false;
  }
  const m = ISO_RE.exec(str);
  if (!m) {
    return false;
  }
  return ehDataReal(Number(m[1]), Number(m[2]), Number(m[3]));
}

export function parseDataBr(str) {
  if (typeof str !== 'string') {
    return null;
  }
  const m = BR_RE.exec(str.trim());
  if (!m) {
    return null;
  }
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  const ano = Number(m[3]);
  if (!ehDataReal(ano, mes, dia)) {
    return null;
  }
  const pad = (n, tam) => String(n).padStart(tam, '0');
  return `${pad(ano, 4)}-${pad(mes, 2)}-${pad(dia, 2)}`;
}
