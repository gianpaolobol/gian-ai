// [Codex] Memoria breve del processo, separata dai voti dell'utente.
// Solo copie dello stesso modello già ammesse e solo per chat ordinarie.
import { MODELLI, type Modello } from './modelli';
const equivalenti = new Set(MODELLI.filter(m => MODELLI.some(x => x.etichetta === m.etichetta && x.fornitore !== m.fornitore)).map(m => m.id));
type Campione = { ora: number; ms: number; errore: boolean };
const finestra = 15 * 60_000;
export class Prestazioni {
  private dati = new Map<string, Campione[]>();
  private recenti(id: string, ora: number) {
    return (this.dati.get(id) ?? []).filter(c => ora >= c.ora && ora - c.ora < finestra);
  }
  osserva(id: string, stato: number, ms: number, ora = Date.now()) {
    if (!equivalenti.has(id) || !Number.isFinite(ms) || ms < 0) return;
    if (stato !== 200 && ![429, 502, 503, 504].includes(stato)) return;
    this.dati.set(id, [...this.recenti(id, ora).slice(-11), { ora, ms, errore: stato !== 200 }]);
  }
  ordina(lista: Modello[], ora = Date.now()) {
    const risultato = lista.slice();
    for (const nome of new Set(lista.map(m => m.etichetta))) {
      const posti = lista.flatMap((m, i) => m.etichetta === nome ? [i] : []);
      if (posti.length !== 2) continue;
      const [i, j] = posti;
      const sintesi = (m: Modello) => {
        const tutti = this.recenti(m.id, ora);
        const tempi = tutti.filter(c => !c.errore).map(c => c.ms).sort((a,b) => a-b);
        return { n: tutti.length, errori: tutti.length - tempi.length,
          mediana: tempi.length >= 3 ? tempi[Math.floor(tempi.length / 2)] : null };
      };
      const a = sintesi(lista[i]), b = sintesi(lista[j]);
      // Se il secondo servizio è ignoto, lo proviamo solo dopo ripetuti guasti.
      const guasti = a.errori >= 2 && a.errori * 2 >= a.n && (b.n === 0 || b.errori * 4 < b.n);
      const lento = a.mediana !== null && b.mediana !== null && !b.errori &&
        a.mediana - b.mediana >= 500 && a.mediana >= b.mediana * 1.3;
      if (guasti || lento) [risultato[i], risultato[j]] = [lista[j], lista[i]];
    }
    return risultato;
  }
}
export const prestazioni = new Prestazioni();
