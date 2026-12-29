import { spawn, type ChildProcess } from 'node:child_process';

/** Una sessione PostgreSQL vera e indipendente, sul database temporaneo di `prova-sql.sh`. Mai un database reale: solo un socket locale. */
export const PG = process.env.PROVA_PG;
export class Sessione {
  private p: ChildProcess; private testo = ''; private coda: { fine: string; si: (v: string) => void; no: (e: Error) => void }[] = []; private n = 0;
  constructor() {
    const [dove, porta, nome] = PG!.split(':'); if (!dove.startsWith('/')) throw new Error('solo un database locale temporaneo');
    this.p = spawn('psql', ['-h', dove, '-p', porta, '-U', 'postgres', '-d', nome, '-qAtX'], { stdio: 'pipe' });
    const arriva = (b: Buffer) => { this.testo += b; for (;;) { const c = this.coda[0]; if (!c) return; const i = this.testo.indexOf(`${c.fine}\n`); if (i < 0) return; const r = this.testo.slice(0, i).trim(); this.testo = this.testo.slice(i + c.fine.length + 1); this.coda.shift(); c.si(r); } };
    this.p.stdout!.on('data', arriva); this.p.stdin!.write('\\o\n\\set VERBOSITY terse\n');
    // Gli errori arrivano sull'altra uscita: si riportano in fila con le risposte.
    this.p.stderr!.on('data', (b) => { this.errore += b; });
  }
  private errore = '';
  /** Una istruzione, una transazione. */
  sql(q: string): Promise<string> {
    const fine = `--fine-${++this.n}--`; this.errore = '';
    return new Promise<string>((si, no) => { this.coda.push({ fine, si, no }); this.p.stdin!.write(`${q.replace(/\n/g, ' ')};\n\\echo :SQLSTATE\n\\echo ${fine}\n`); })
      .then((r) => { const righe = r.split('\n'), stato = righe.pop(); if (stato !== '00000') throw new Error(`${stato} ${this.errore}`); return righe.join('\n'); });
  }
  /** Come PostgREST: nomi degli argomenti, ruolo del server, risposta JSON. */
  async rpc(nome: string, a: Record<string, unknown>, poi?: string): Promise<{ stato: number; corpo: any; poi?: string }> {
    if (!/^[a-z_]+$/.test(nome)) throw new Error('nome'); const v = (x: unknown) => x === null ? 'null' : typeof x === 'object' ? `'${JSON.stringify(x).replace(/'/g, "''")}'` : `'${String(x).replace(/'/g, "''")}'`;
    const chiama = `select coalesce(to_jsonb(${nome}(${Object.entries(a).map(([k, x]) => `${k} => ${v(x)}`).join(', ')}))::text, 'null')`;
    // `poi` si legge nella stessa transazione, con i suoi blocchi ancora in mano: dice com'era il mondo nell'istante della decisione.
    try { const [r, dopo] = (await this.sql(poi ? `begin; ${chiama}; ${poi}; commit` : chiama)).split('\n'); if (!r) throw new Error('transazione annullata'); return { stato: 200, poi: dopo, corpo: r === '""' ? null /* una funzione senza risultato */ : JSON.parse(r) }; } catch (e) { return { stato: /^42883/.test((e as Error).message) ? 404 : 400, corpo: { message: (e as Error).message } }; }
  }
  chiudi() { this.p.stdin!.end(); }
}
