import { fetch as fetchExpo } from 'expo/fetch';
import { Platform } from 'react-native';
import { supabase } from './supabase';

const base = Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');

export class ErroreRete extends Error {
  constructor(messaggio: string, readonly codice = 'rete') { super(messaggio); }
}

export async function chiama(percorso: string, init: { method?: string; body?: string | Blob | Uint8Array<ArrayBuffer>; tipo?: string; signal?: AbortSignal } = {}): Promise<Response> {
  const { data } = await supabase().auth.getSession();
  let r: Response;
  try {
    r = (await (Platform.OS === 'web' ? fetch : (fetchExpo as unknown as typeof fetch))(`${base}/api/${percorso}`, {
      method: init.method ?? 'POST',
      body: init.body as BodyInit | undefined,
      signal: init.signal,
      headers: {
        authorization: `Bearer ${data.session?.access_token ?? ''}`,
        ...(init.body ? { 'content-type': init.tipo ?? 'application/json' } : {}),
      },
    })) as Response;
  } catch (e) {
    if (init.signal?.aborted) throw e;
    throw new ErroreRete('Connessione assente. Controlla la rete e riprova.');
  }
  if (!r.ok) {
    const e = (await r.json().catch(() => null)) as { errore?: string; codice?: string } | null;
    throw new ErroreRete(e?.errore ?? 'Il server non risponde. Riprova.', e?.codice);
  }
  return r;
}

export type Messaggio = { ruolo: 'user' | 'assistant'; testo: string; modello?: string | null };
export type Risposta = { testo: string; modello: string; fornitore: string; id: string };

export async function chiedi(messaggi: Messaggio[], o: { consensoDati: boolean; modello?: string; vocale?: boolean; signal?: AbortSignal }): Promise<Risposta> {
  const { signal, ...resto } = o;
  const recenti = messaggi.slice(-40).map(({ ruolo, testo }) => ({ ruolo, testo }));
  return (await chiama('chat', { body: JSON.stringify({ messaggi: recenti, ...resto }), signal })).json();
}

export type ModelloDisponibile = { id: string; etichetta: string; fornitore: string; attitudini: string[] };
export type Account = { proprietario: boolean; vocePersonale: boolean; modelli: ModelloDisponibile[] };
export const leggiAccount = async (consenso: boolean): Promise<Account> =>
  (await chiama(`account?consenso=${consenso ? 'si' : 'no'}`, { method: 'GET' })).json();
