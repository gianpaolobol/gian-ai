import { GIORNI_VERIFICA, FORNITORI, fornitoreAttivo, type NomeFornitore, TRASCRIZIONI } from './modelli';
import { GENERATORI } from './immagini';
import { motoriAttivi } from './ricerca';
import { disponibili } from './orchestratore';
import { puoCercare, puoDisegnare, puoTrascrivere } from './destinatari';
import type { Consenso } from '@/lib/consenso';

/** Una riga di `uso_modelli`: quante richieste ha già fatto oggi un modello, contate dal database a ogni invio. */
export type Riga = { modello: string; giorno: string; richieste_giorno: number; pausa_fino: string | null };
export type Quota = { usate: number; totale: number };
export type Uso = {
  aggiornato: string;
  attivo?: boolean;
  misure?: import('./monitor').Statistica[] | null;
  tavily?: Awaited<ReturnType<typeof import('./monitor').leggiTavily>>;
  web: (Quota & { id: string; nome: string; pausa: boolean })[];
  avvisi: string[]; modelli: (Quota & { id: string; nome: string; pausa: boolean })[]; ai: Quota; ricerche: Quota; voce: Quota; immagini: Quota; /** Fornitori fermi: ciò che non hanno usato non è disponibile. */ fermi: string[]; ricarica: string };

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
  const web = motoriAttivi(env).filter((m) => puoCercare(m.id, chiuso, env));
  const motori = somma(web);
  const mezzanotte = new Date(`${oggi}T00:00:00Z`).getTime() + 86_400_000;
  const attivi = disponibili({ proprietario: true, consenso, env });
  const avvisi: string[] = [];
  for (const nome of new Set(attivi.map(x => x.fornitore))) {
    const voce = (env.FORNITORI_GRATUITI_VERIFICATI ?? '').split(',').find(x => x.trim().toLowerCase().startsWith(nome + ':'));
    const quando = Date.parse((voce?.trim().split(':')[1] ?? '') + 'T00:00:00Z') + GIORNI_VERIFICA * 86_400_000;
    if (quando >= ora && quando - ora <= 7 * 86_400_000)
      avvisi.push('Rinnova la verifica gratuita di ' + FORNITORI[nome].nome + ' prima del ' + new Date(quando).toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' }) + '.');
  }
  // [Codex] La soglia usa i tetti configurati, mai il saldo dell'account.
  for (const m of [...new Map([...attivi, ...web].map(x => [x.id, x])).values()]) {
    const { usate } = somma([m]);
    if (usate >= m.giorno * 0.8) avvisi.push(m.id + ' · ' + (usate >= m.giorno ? 'limite interno raggiunto' : 'resta al massimo il 20% del limite interno'));
  }
  return {
    aggiornato: new Date(ora).toISOString(),
    web: web.map(m => ({ id: m.id, nome: m.id === 'web-tavily' ? 'Tavily' : m.id === 'web-groq' ? 'Groq 120B web' : 'Groq 20B condiviso con la chat',
      pausa: [m.id, 'fornitore:' + m.fornitore].some(id => Date.parse(per.get(id)?.pausa_fino ?? '') > ora), ...somma([m]) })),
    avvisi,
    modelli: attivi.map(m => ({ id: m.id, nome: m.etichetta + ' · ' + FORNITORI[m.fornitore].nome,
      pausa: [m.id, 'fornitore:' + m.fornitore].some(id => Date.parse(per.get(id)?.pausa_fino ?? '') > ora), ...somma([m]) })),
    ai: somma(attivi),
    ricerche: { usate: cercate, totale: cercate + Math.max(0, Math.min(limiteRicerca(env) - cercate, motori.totale - motori.usate)) },
    voce: somma(fornitoreAttivo('groq', env) && puoTrascrivere(consenso, env) ? TRASCRIZIONI : []),
    immagini: somma(fornitoreAttivo('cloudflare', env) && puoDisegnare(consenso, env) ? GENERATORI : []),
    fermi: [...fermi], ricarica: new Date(mezzanotte).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }),
  };
}
