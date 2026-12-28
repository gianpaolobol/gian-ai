import { vi } from 'vitest';
import { PERMESSI, VERSIONE } from '@/lib/consenso';
import { DbApi } from './db-api.mjs';

/** Gli orologi veri, presi prima che una prova li sposti. */
const DATA = Date.now.bind(Date), MONO = performance.now.bind(performance);

/**
 * Il database per i test della rotta: il modello fedele di `db-api.mjs`, con due punti in cui intervenire. `prima` = la richiesta sta arrivando;
 * `dopo` = la transazione è finita e la risposta non è ancora tornata alla rotta. È lì che ChatGPT ha trovato API40D-1 e 2.
 * `passa` sposta avanti tutti gli orologi: quello del server e quello del database, che può anche essere sfasato.
 */
export class Mondo {
  prima: (nome: string, a: any) => Response | null | void = () => null;
  dopo: (nome: string, corpo: any) => Response | null | void = () => null;
  /** Un conto nuovo per ogni domanda, se la prova non riguarda i tetti. */
  tetti = false;
  spostato = 0; sfasato = 0;
  db: any;
  constructor(readonly impronta: string, scelte: { web?: boolean; ricordi?: any; permessi?: readonly string[] } = {}) {
    this.db = new DbApi(() => DATA() + this.spostato + this.sfasato);
    this.db.persone.set('u', { proprietario: true }); this.db.piano = 1e9; Object.assign(this.db.imp, { giornoMax: 1e9, minutoMax: 1e9 });
    this.db.crea_chiave({ p_utente: 'u', p_nome: 'Prova', p_impronta: impronta, p_coda: 'abcd', p_ricordi: false, p_web: true });
    this.web = scelte.web ?? true; this.ricordi = scelte.ricordi ?? null; this.permessi = scelte.permessi ?? PERMESSI;
  }
  get k() { return this.db.chiavi.find((x: any) => x.impronta === this.impronta); }
  set web(v: any) { if (this.k) this.k.web = v; }
  set ricordi(v: any) { if (this.k) this.k.ricordi = Boolean(v); this.db.ricordi.set('u', v ?? []); }
  set permessi(v: readonly string[]) { this.db.permessi.set('u', { permessi: [...v], versione: VERSIONE }); }
  passa(ms: number) { this.spostato += ms; }
  /** Il tasto «Annulla». Zero = confermato. */
  annulla(): number { return this.db.annulla_chiave({ p_utente: 'u', p_id: null }); }
  get chiesta() { return !this.k || this.k.annullata; }
  get confermata() { return this.chiesta && this.annulla() === 0; }
  rpc(nome: string, a: any): Response {
    const subito = this.prima(nome, a); if (subito) return subito;
    if (nome === 'apri_chiave' && !this.tetti) { this.db.usoApi.clear(); this.db.modelli.clear(); }
    const { stato, corpo } = this.db.chiama(nome, a), altra = this.dopo(nome, corpo);
    return altra ?? Response.json(corpo, { status: stato });
  }
}
/** Gli orologi del server seguono quelli del mondo. */
export function orologi(m: () => Mondo) {
  vi.spyOn(Date, 'now').mockImplementation(() => DATA() + m().spostato); vi.spyOn(performance, 'now').mockImplementation(() => MONO() + m().spostato);
}
