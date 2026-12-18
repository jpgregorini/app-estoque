export const FOTO_BUCKET = 'produto-fotos';

// Caminho do objeto no bucket: <user_id>/<upload_id>/<lado>.jpg
export function buildFotoPath(userId, uploadId, lado) {
  return `${userId}/${uploadId}/${lado}.jpg`;
}
