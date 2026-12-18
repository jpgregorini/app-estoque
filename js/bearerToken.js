// Extrai o access_token de um header "Authorization: Bearer <token>".
// Retorna null se o header estiver ausente, não for Bearer ou vier sem token.
export function extractBearerToken(header) {
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(\S+)\s*$/i);
  return match ? match[1] : null;
}
