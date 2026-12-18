export const MAX_TOTAL_BASE64_LENGTH = 4_000_000;

const MEDIA_TYPES_VALIDOS = ['image/jpeg', 'image/png', 'image/webp'];
const ROTULOS = { frente: 'Foto da frente:', verso: 'Foto do verso:' };
const ORDEM_LADOS = ['frente', 'verso'];

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'RequestError';
    this.status = status;
  }
}

// Valida as fotos recebidas e monta o content da mensagem pra IA:
// [rótulo, imagem] por foto (frente → verso) + texto final.
export function buildUserContent(images) {
  if (!Array.isArray(images)) {
    throw new RequestError(400, 'images deve ser uma lista de fotos');
  }
  if (images.length === 0) {
    throw new RequestError(400, 'Envie pelo menos a foto da frente');
  }
  if (images.length > 2) {
    throw new RequestError(400, 'Envie no máximo 2 fotos (frente e verso)');
  }

  const porLado = new Map();
  let totalBase64 = 0;
  for (const item of images) {
    if (!item || typeof item !== 'object') {
      throw new RequestError(400, 'Foto inválida');
    }
    const { imageBase64, mediaType, lado } = item;
    if (!ORDEM_LADOS.includes(lado)) {
      throw new RequestError(400, 'lado deve ser "frente" ou "verso"');
    }
    if (porLado.has(lado)) {
      throw new RequestError(400, `Foto do lado "${lado}" repetida`);
    }
    if (typeof imageBase64 !== 'string' || imageBase64.length === 0) {
      throw new RequestError(400, 'imageBase64 é obrigatório');
    }
    if (!MEDIA_TYPES_VALIDOS.includes(mediaType)) {
      throw new RequestError(400, `mediaType deve ser um destes: ${MEDIA_TYPES_VALIDOS.join(', ')}`);
    }
    totalBase64 += imageBase64.length;
    porLado.set(lado, { imageBase64, mediaType });
  }

  if (!porLado.has('frente')) {
    throw new RequestError(400, 'A foto da frente é obrigatória');
  }
  if (totalBase64 > MAX_TOTAL_BASE64_LENGTH) {
    throw new RequestError(413, 'Imagens muito grandes');
  }

  const content = [];
  for (const lado of ORDEM_LADOS) {
    const foto = porLado.get(lado);
    if (!foto) continue;
    content.push({ type: 'text', text: ROTULOS[lado] });
    content.push({ type: 'image', source: { type: 'base64', media_type: foto.mediaType, data: foto.imageBase64 } });
  }
  content.push({ type: 'text', text: 'Analise as fotos deste produto de estoque.' });
  return content;
}
