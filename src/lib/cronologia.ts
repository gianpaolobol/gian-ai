import type { Messaggio } from './api';
import { supabase } from './supabase';

export type Conversazione = { id: string; titolo: string };
const errore = (e: unknown) => { if (e) throw e; };
const TITOLO_MAX = 60;

export async function elencaConversazioni(): Promise<Conversazione[]> {
  const { data, error } = await supabase().from('conversazioni').select('id,titolo').order('aggiornata_il', { ascending: false }).limit(200);
  errore(error);
  return data ?? [];
}

/** Apre una conversazione nuova con il titolo preso dalla prima domanda, o segna come recente quella esistente. */
export async function preparaConversazione(id: string | null, domanda: string): Promise<string> {
  const db = supabase();
  if (id) {
    errore((await db.from('conversazioni').update({ aggiornata_il: new Date().toISOString() }).eq('id', id)).error);
    return id;
  }
  const { data, error } = await db.from('conversazioni').insert({ titolo: domanda.replace(/\s+/g, ' ').trim().slice(0, TITOLO_MAX) }).select('id').single();
  errore(error);
  return (data as { id: string }).id;
}

export async function rinominaConversazione(id: string, titolo: string): Promise<void> {
  errore((await supabase().from('conversazioni').update({ titolo }).eq('id', id)).error);
}
export async function eliminaConversazione(id: string): Promise<void> {
  errore((await supabase().from('conversazioni').delete().eq('id', id)).error);
}

export async function leggiMessaggi(conversazione: string): Promise<(Messaggio & { id: number })[]> {
  const { data, error } = await supabase().from('messaggi').select('id,ruolo,testo,modello').eq('conversazione', conversazione).order('id');
  errore(error);
  return data as (Messaggio & { id: number })[];
}
export async function salvaMessaggio(conversazione: string, m: Messaggio): Promise<number> {
  const { data, error } = await supabase().from('messaggi').insert({ conversazione, ruolo: m.ruolo, testo: m.testo, ...(m.modello ? { modello: m.modello } : {}) }).select('id').single();
  errore(error);
  return (data as { id: number }).id;
}
export async function eliminaMessaggio(id: number): Promise<void> {
  errore((await supabase().from('messaggi').delete().eq('id', id)).error);
}
