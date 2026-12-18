function textoNaoVazio(valor) {
  if (typeof valor !== 'string') {
    return null;
  }
  const limpo = valor.trim();
  return limpo === '' ? null : limpo;
}

export function nomeResponsavel(user) {
  const meta = user?.user_metadata;
  return (
    textoNaoVazio(meta?.full_name) ??
    textoNaoVazio(meta?.name) ??
    textoNaoVazio(user?.email) ??
    'Sem nome'
  );
}
