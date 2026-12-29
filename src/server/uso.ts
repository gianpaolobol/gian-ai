import { FORNITORI, fornitoreAttivo, type NomeFornitore, TRASCRIZIONI } from './modelli';
import { GENERATORI } from './immagini';
import { motoriAttivi } from './ricerca';
import { disponibili } from './orchestratore';
import { puoCercare, puoDisegnare, puoTrascrivere } from './destinatari';
import type { Consenso } from '@/lib/consenso';

/** Una riga di `uso_modelli`: quante richieste ha già fatto oggi un modello, contate dal database a ogni invio. */
export type Riga = { modello: string; giorno: string; richieste_giorno: number; pausa_fino: string | null };
export type Quota = { usate: number; totale: number };
export type Uso = { ai: Quota; ricerche: Quota; voce: Quota; immagini: Quota; /** Fornitori fermi: ciò che non hanno usato non è disponibile. */ fermi: string[]; ricarica: string };

/** Il tetto di ricerche al giorno del proprietario, lo stesso di `prenota_ricerca`. */
// Prima della 0013 vale 40. Il rilascio conferma esplicitamente la migrazione.
const limiteRicerca = (env: Record<string, string | undefined>) => env.RICERCA_0013 === 'applicata' ? 62 : 40;
/** Una pausa breve passa da sola; una lunga toglie davvero capacità. */
const LUNGA = 3_600_000;

/**
 * La capacità gratuita vera di oggi: la somma dei tetti delle AI che questa persona può usare adesso, e quanto ne è già stato usato.
 * Niente stime: usato e tetti sono gli stessi numeri con cui il database concede o rifiuta una richiesta.
 */
export function contaUso(righe: Riga[], cercate: number, consenso: Consenso, env: Record<string, string | undefined> = process.env, ora = Date.now()): Uso {
  const oggi = new Date(ora).toISOString().slice(0, 10), per = new Map(righe.map((r) => [r.modello, r])), fermi = new Set<string>();
  const ferma = (id: string) => Date.parse(per.get(id)?.pausa_fino ?? '') - ora > LUNGA;
  const somma = (elenco: readonly { id: string; fornitore: string; giorno: number }[]): Quota => {
    const q = { usate: 0, totale: 0 };
    for (const m of elenco) {
      const r = per.get(m.id), usate = r?.giorno === oggi ? r.richieste_giorno : 0, spento = ferma(`fornitore:${m.fornitore}`);
      if (spento) fermi.add(FORNITORI[m.fornitore as NomeFornitore]?.nome ?? 'Tavily');
      q.usate += usate; q.totale += spento || ferma(m.id) ? usate : Math.max(m.giorno, usate);
    }
    return q;
  };
  const chiuso = { proprietario: true, consenso, chiuso: true };
  // Per le ricerche ci sono due limiti, quello dei motori e quello della persona: vale il più stretto.
  const motori = somma(motoriAttivi(env).filter((m) => puoCercare(m.id, chiuso, env)));
  const mezzanotte = new Date(`${oggi}T00:00:00Z`).getTime() + 86_400_000;
  return {
    ai: somma(disponibili({ proprietario: true, consenso, env })),
    ricerche: { usate: cercate, totale: cercate + Math.max(0, Math.min(limiteRicerca(env) - cercate, motori.totale - motori.usate)) },
    voce: somma(fornitoreAttivo('groq', env) && puoTrascrivere(consenso, env) ? TRASCRIZIONI : []),
    immagini: somma(fornitoreAttivo('cloudflare', env) && puoDisegnare(consenso, env) ? GENERATORI : []),
    fermi: [...fermi], ricarica: new Date(mezzanotte).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }),
  };
}
