import { RICORDO_MAX, dividi, uguali, type Ricordo, type RicordoProposto, type TipoRicordo } from './ricordi-formato';
import { contieneSegreti } from './segreti';
import { identita } from '@/lib/identita';
import { supabase } from './supabase';

export * from './ricordi-formato';
const db = () => supabase(identita()).from('ricordi');

export async function elencaRicordi(): Promise<Ricordo[]> {
  const { data, error } = await db().select('id,tipo,testo').order('aggiornato_il', { ascending: false }).order('id', { ascending: false }).limit(500);
  if (error) throw new Error('Non riesco a leggere la memoria. Riprova.');
  return data as Ricordo[];
}

const controlla = (testo: string) => {
  if (contieneSegreti(testo)) throw new Error('Password e chiavi non vanno in memoria: arriverebbero alle AI.');
  if (testo.length > RICORDO_MAX) throw new Error(`Un ricordo può avere al massimo ${RICORDO_MAX} caratteri. Dividilo in più ricordi.`);
};
const esito = (error: { message: string } | null) => {
  if (error) throw new Error(/memoria piena/.test(error.message) ? 'La memoria è piena: 500 ricordi. Cancellane qualcuno.' : 'Ricordo non salvato. Riprova.');
};

/** Salva le righe nuove e restituisce quante sono: quelle già presenti si saltano. */
export async function aggiungiRicordi(tipo: TipoRicordo, testo: string): Promise<number> {
  const righe = dividi(testo);
  righe.forEach(controlla);
  const chi = identita();
  const noti = (await elencaRicordi()).map((r) => r.testo);
  const nuove = righe.filter((r, i) => !noti.some((n) => uguali(n, r)) && righe.findIndex((x) => uguali(x, r)) === i);
  if (nuove.length) esito((await supabase(chi).from('ricordi').insert(nuove.map((t) => ({ tipo, testo: t })))).error);
  return nuove.length;
}
export async function cambiaRicordo(id: number, tipo: TipoRicordo, testo: string): Promise<void> {
  controlla(testo);
  esito((await db().update({ tipo, testo, aggiornato_il: new Date().toISOString() }).eq('id', id)).error);
}
export async function salvaProposta(r: RicordoProposto): Promise<void> {
  if (r.id) await cambiaRicordo(r.id, r.tipo, r.testo); else await aggiungiRicordi(r.tipo, r.testo);
}
export async function eliminaRicordo(id: number): Promise<void> {
  if ((await db().delete().eq('id', id)).error) throw new Error('Ricordo non cancellato. Riprova.');
}
export async function svuotaMemoria(): Promise<void> {
  if ((await db().delete().gt('id', 0)).error) throw new Error('Memoria non cancellata. Riprova.');
}
