import { verifica, type Identita } from './identita';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const chiave = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const configurato = Boolean(url && chiave);

let dati: { chi: Identita; client: SupabaseClient } | undefined;
let istanza: SupabaseClient | null = null;

/** Creato al primo uso nel client: durante il rendering lato server non esiste archivio locale. */
export function supabase(chi?: Identita): SupabaseClient {
  if (!url || !chiave) throw new Error('Supabase non configurato');
  // PostgREST può risolvere il token ben dopo la creazione della query.
  if (chi) {
    verifica(chi);
    if (dati?.chi !== chi) {
      const client = createClient(url, chiave, {
        accessToken: async () => {
          verifica(chi);
          const { data } = await supabase().auth.getSession();
          if (!data.session || !chi.id) throw new Error('Accesso richiesto.');
          verifica(chi, data.session.user.id);
          return data.session.access_token;
        },
        global: { fetch: (input, init) => {
          verifica(chi);
          return fetch(input, { ...init, signal: chi.signal });
        } },
      });
      dati = { chi, client };
    }
    return dati.client;
  }
  istanza ??= createClient(url, chiave, {
    auth: {
      ...(Platform.OS === 'web' ? {} : { storage: AsyncStorage }),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: Platform.OS === 'web',
    },
  });
  return istanza;
}
