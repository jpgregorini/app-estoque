import { supabase } from './supabaseClient.js';

export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  });
  if (error) throw error;
}

export async function signOut() {
  // scope 'local': sai só neste dispositivo, sem derrubar as sessões do usuário nos outros.
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

// Entrega `session | null` ao callback: uma vez com o estado inicial (getSession)
// e depois só quando o usuário muda (login/logout). Eventos como TOKEN_REFRESHED
// ou re-disparos de INITIAL_SESSION para o mesmo usuário são ignorados.
export function onSession(callback) {
  let iniciou = false;
  let ultimoUserId = null;

  function entregar(session) {
    const userId = session?.user?.id ?? null;
    if (iniciou && userId === ultimoUserId) return;
    iniciou = true;
    ultimoUserId = userId;
    callback(session ?? null);
  }

  supabase.auth.getSession()
    .then(({ data }) => entregar(data.session))
    .catch(() => entregar(null));
  supabase.auth.onAuthStateChange((_event, session) => entregar(session));
}
