import type { Messaggio } from './api';
import { identita } from '@/lib/identita';
import { supabase } from './supabase';

export type Conversazione = { id: string; titolo: string; aggiornata_il?: string };
const errore = (e: unknown) => { if (e) throw e; };
const TITOLO_MAX = 60;
/** Senza la migrazione 0007 la colonna `prova` manca: la chat si salva lo stesso e, riaperta, vale come riservata. */
const senzaProva = (e: { code?: string; message?: string }) => ['42703', 'PGRST204'].includes(e.code ?? '') && /prova/.test(e.message ?? '');

export async function elencaConversazioni(): Promise<Conversazione[]> {
  const { data, error } = await supabase(identita()).from('conversazioni').select('id,titolo,aggiornata_il').order('aggiornata_il', { ascending: false }).limit(200);
  errore(error);
  return data ?? [];
}

/** Apre una conversazione nuova con il titolo preso dalla prima domanda, o segna come recente quella esistente. */
export async function preparaConversazione(id: string | null, domanda: string): Promise<string> {
  const db = supabase(identita());
  if (id) {
    errore((await db.from('conversazioni').update({ aggiornata_il: new Date().toISOString() }).eq('id', id)).error);
    return id;
  }
  const { data, error } = await db.from('conversazioni').insert({ titolo: domanda.replace(/\s+/g, ' ').trim().slice(0, TITOLO_MAX) }).select('id').single();
  errore(error);
  return (data as { id: string }).id;
}

export async function rinominaConversazione(id: string, titolo: string): Promise<void> {
  errore((await supabase(identita()).from('conversazioni').update({ titolo }).eq('id', id)).error);
}
export async function eliminaConversazione(id: string): Promise<void> {
  errore((await supabase(identita()).from('conversazioni').delete().eq('id', id)).error);
}

/** La repo di una proposta riaperta, solo se il server l'aveva già controllata e legata. Senza la migrazione 0011, o se non si legge, la proposta si vede ma non si approva. */
async function conRepo<T extends Messaggio & { id: number }>(letti: T[]): Promise<(T & { repo?: string })[]> {
  const con = letti.filter((m) => m.ruolo === 'assistant' && m.testo.includes('<<<MODIFICA')).map((m) => m.id); if (!con.length) return letti;
  const { data } = await supabase(identita()).from('approvazioni').select('messaggio,repo').in('messaggio', con).then((r) => r, () => ({ data: null }));
  const repo = new Map((data as { messaggio: number; repo: string }[] | null)?.map((x) => [x.messaggio, x.repo])); return letti.map((m) => (repo.has(m.id) ? { ...m, repo: repo.get(m.id) } : m));
}
export async function leggiMessaggi(conversazione: string): Promise<(Messaggio & { id: number; repo?: string })[]> {
  const chi = identita();
  const chiedi = (colonne: string) => supabase(chi).from('messaggi').select(colonne).eq('conversazione', conversazione).order('id');
  let { data, error } = await chiedi('id,ruolo,testo,modello,prova');
  if (error && senzaProva(error)) ({ data, error } = await chiedi('id,ruolo,testo,modello'));
  errore(error);
  return conRepo(data as unknown as (Messaggio & { id: number })[]);
}
export async function salvaMessaggio(conversazione: string, m: Messaggio): Promise<number> {
  const chi = identita();
  const salva = (prova: object) => supabase(chi).from('messaggi').insert({ conversazione, ruolo: m.ruolo, testo: m.testo, ...(m.modello ? { modello: m.modello } : {}), ...prova }).select('id').single();
  let { data, error } = await salva(m.prova ? { prova: m.prova } : {});
  if (error && m.prova && senzaProva(error)) ({ data, error } = await salva({}));
  errore(error);
  return (data as { id: number }).id;
}
export async function eliminaMessaggio(id: number): Promise<void> {
  errore((await supabase(identita()).from('messaggi').delete().eq('id', id)).error);
}

const giorno = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Le chat arrivano dalla più recente: si dividono per periodo, con il titolo prima di ogni gruppo. */
export function perPeriodo(elenco: Conversazione[], adesso = new Date()): (Conversazione | string)[] {
  let ultimo = '';
  return elenco.flatMap((c) => {
    const giorni = c.aggiornata_il ? Math.round((giorno(adesso) - giorno(new Date(c.aggiornata_il))) / 86_400_000) : 0;
    const nome = giorni <= 0 ? 'Oggi' : giorni === 1 ? 'Ieri' : giorni < 7 ? 'Ultimi 7 giorni' : giorni < 31 ? 'Ultimi 30 giorni' : 'Più vecchie';
    const righe = nome === ultimo ? [c] : [nome, c];
    ultimo = nome;
    return righe;
  });
}
