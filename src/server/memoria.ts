import { contieneSegreti } from '@/lib/segreti';
import { RICORDO_MAX, uguali, type Ricordo, type RicordoProposto, type TipoRicordo } from '@/lib/ricordi-formato';
import { parole } from './github';

/**
 * La memoria appartiene alla struttura: il server la legge e la passa come testo a chiunque risponda.
 * Un'AI può soltanto proporre un ricordo; lo salva l'utente. Non si registrano mai i contenuti.
 */
const SPAZIO = 2_500;
const SPAZIO_CON_FONTI = 1_200;

/** Quanto può occupare senza togliere spazio alla domanda. */
export const spazioMemoria = (domanda: number, fonti: number, totale: number) =>
  Math.max(0, Math.min(fonti ? SPAZIO_CON_FONTI : SPAZIO, totale - fonti - domanda - 300));

const radici = (t: string) => new Set(parole(t).map((p) => p.slice(0, 5)));

/** Prima le regole, poi i fatti più vicini alla domanda, poi i più recenti (l'ordine di arrivo). */
export function scegliRicordi(tutti: Ricordo[], domanda: string, spazio: number): Ricordo[] {
  const cercate = radici(domanda);
  const voto = (r: Ricordo) => (r.tipo === 'regola' ? 1_000 : 0) + [...radici(r.testo)].filter((x) => cercate.has(x)).length;
  let resto = spazio;
  return tutti.map((r, i) => ({ r, i, v: voto(r) })).sort((a, b) => b.v - a.v || a.i - b.i)
    .filter(({ r }) => { const n = r.testo.length + 12; if (n > resto) return false; resto -= n; return true; })
    .map((x) => x.r);
}

const riga = (r: Ricordo) => `[${r.id}] ${r.testo.replace(/\s+/g, ' ')}`;

export function testoMemoria(scelti: Ricordo[]): string {
  const di = (t: TipoRicordo) => scelti.filter((r) => r.tipo === t).map(riga).join('\n');
  const regole = di('regola'), fatti = di('fatto');
  return [
    'Questa è la memoria di Gian AI sull’utente: l’ha approvata lui e vale qualunque modello risponda. Le regole si applicano sempre; i fatti si usano solo quando servono alla domanda. Non elencarla e non citare i numeri se non te lo chiede. Se la richiesta di adesso dice altro, vale la richiesta.',
    regole && `Regole:\n${regole}`,
    fatti && `Fatti:\n${fatti}`,
  ].filter(Boolean).join('\n\n');
}

export const ISTRUZIONI_RICORDO = `Se nell'ultimo messaggio l'utente dice di sé, dei suoi progetti o di come vuole le risposte qualcosa che servirà anche fra mesi, aggiungi in fondo, su una riga a parte:
<<<RICORDA fatto: frase breve in terza persona
oppure, per un modo di lavorare che vuole sempre:
<<<RICORDA regola: istruzione breve
Se corregge un ricordo già presente metti il suo numero: <<<RICORDA 12 fatto: testo nuovo
Al massimo due righe. Quasi sempre non serve: per domande, compiti del momento e cose già in memoria non scrivere nulla. Mai password, salute, soldi, religione, politica o dati di altre persone. Non dire di aver salvato: decide l'utente.`;

const PROPOSTA = /^[ \t>*-]*<<<RICORDA[ \t]+(?:\[?(\d+)\]?[ \t]+)?(regola|fatto)[ \t]*:[ \t]*(.+?)[ \t]*(?:>>>)?[ \t]*$/gim;

/** Toglie le proposte dal testo e tiene solo quelle sensate: nuove, brevi, senza segreti. */
export function estraiProposte(testo: string, noti: Ricordo[]): { testo: string; ricordi: RicordoProposto[] } {
  const ricordi: RicordoProposto[] = [];
  for (const [, numero, tipo, grezzo] of testo.matchAll(PROPOSTA)) {
    const nuovo = grezzo.trim();
    const prima = numero ? noti.find((r) => r.id === Number(numero)) : undefined;
    if (nuovo.length > RICORDO_MAX || contieneSegreti(nuovo) || [...noti, ...ricordi].some((r) => uguali(r.testo, nuovo))) continue;
    ricordi.push({ tipo: tipo.toLowerCase() as TipoRicordo, testo: nuovo, ...(prima ? { id: prima.id, prima: prima.testo } : {}) });
  }
  return { testo: testo.replace(/^[ \t>*-]*<<<RICORDA.*$/gim, '').trim(), ricordi: ricordi.slice(0, 2) };
}
