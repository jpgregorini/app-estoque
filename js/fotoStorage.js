import { supabase } from './supabaseClient.js';
import { FOTO_BUCKET } from './fotoPath.js';

// upsert: um retry com o mesmo caminho sobrescreve em vez de deixar objeto órfão.
export async function uploadFoto(path, blob) {
  const { error } = await supabase.storage
    .from(FOTO_BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: true });
  if (error) throw error;
}
