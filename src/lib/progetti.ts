import { identita } from '@/lib/identita';
import { supabase } from './supabase';
import type { Allegato } from './opere';

export type Progetto = { id: string; nome: string; note: string; versione: number };
const campi = 'id,nome,note,versione';
const cambiato = 'Il progetto è cambiato in un’altra finestra. Riapri la scheda prima di continuare.';
export async function progetti(): Promise<Progetto[]> {
  const { data, error } = await supabase(identita()).from('progetti').select(campi).order('aggiornato', { ascending: false });
  if (error) throw new Error('Non riesco ad aprire i progetti. Riprova.');
  return data;
}
export async function salvaProgetto(nome: string, note: string, p?: Progetto): Promise<Progetto> {
  const tabella = supabase(identita()).from('progetti'), dati = { nome: nome.trim(), note: note.trim() };
  const q = p ? tabella.update(dati).eq('id', p.id).eq('versione', p.versione) : tabella.insert(dati);
  const { data, error } = await q.select(campi).maybeSingle();
  if (error) throw new Error('Salvataggio non riuscito. Controlla la rete e il limite di 100 progetti.');
  if (!data) throw new Error(cambiato);
  return data;
}
export async function eliminaProgetto(p: Progetto) {
  const { data, error } = await supabase(identita()).from('progetti').delete().eq('id', p.id).eq('versione', p.versione).select('id').maybeSingle();
  if (error) throw new Error('Eliminazione non riuscita.');
  if (!data) throw new Error(cambiato);
}
export function scheda(p: Progetto): Allegato {
  return { tipo: 'lettura', id: 'progetto' + p.id.replace(/-/g, '') + 'v' + p.versione,
    nome: p.nome, scheda: '[Progetto · versione ' + p.versione + ']\n' + p.note };
}
