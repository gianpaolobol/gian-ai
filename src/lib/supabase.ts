import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const chiave = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const configurato = Boolean(url && chiave);

let istanza: SupabaseClient | null = null;

/** Creato al primo uso nel client: durante il rendering lato server non esiste archivio locale. */
export function supabase(): SupabaseClient {
  if (!url || !chiave) throw new Error('Supabase non configurato');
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
