import type { Modifica } from '@/lib/modifiche';
import { ErroreApi } from './contesto';
import { github, leggibile, schedaAmmessa } from './github';

/**
 * Applica una modifica approvata dal proprietario: sempre su un ramo nuovo e con una pull request.
 * Non scrive mai sul ramo principale, non unisce e non cancella.
 */
/** In due richieste dell'app. Controllo: accesso, turno, scheda, ramo, un file per volta, fine = 7. Scrittura: accesso, turno, due letture, ramo, due file, PR, fine = 9. */
const MAX_FILE = 2;
const MAX_MODIFICHE = 10;
const MAX_TESTO = 20_000;
const PROTETTI = /^\.github\/|(^|\/)LINEE_GUIDA\.md$/i;

const no = (messaggio: string, stato = 422) => new ErroreApi(stato, 'modifica', messaggio);
const percorsoApi = (p: string) => p.split('/').map(encodeURIComponent).join('/');

export function valida(v: unknown): Modifica[] {
  if (!Array.isArray(v) || !v.length || v.length > MAX_MODIFICHE) throw no('La proposta non è valida.', 400);
  const m = v.map((x: any): Modifica => {
    if (typeof x?.file !== 'string' || typeof x.cerca !== 'string' || typeof x.sostituisci !== 'string') throw no('La proposta non è valida.', 400);
    if (x.cerca.length + x.sostituisci.length > MAX_TESTO) throw no('La modifica è troppo grande.', 413);
    return { file: x.file, cerca: x.cerca, sostituisci: x.sostituisci };
  });
  for (const { file, cerca, sostituisci } of m) {
    const parti = file.split('/');
    if (file.length > 300 || /[\\\u0000-\u001f]/.test(file) || parti.some((p) => !p || p === '.' || p === '..')) throw no('Percorso del file non valido.', 400);
    if (!leggibile(file) || PROTETTI.test(file)) throw no(`Il file ${file} è protetto: Gian AI non può modificarlo.`, 403);
    if (cerca === sostituisci) throw no('La proposta non cambia nulla.');
    if (sostituisci.includes('[segreto nascosto]')) throw no('La proposta toccherebbe un segreto nascosto: va fatta a mano.');
  }
  if (new Set(m.map((x) => x.file)).size > MAX_FILE) throw no(`Al massimo ${MAX_FILE} file per volta: dividi la richiesta.`);
  return m;
}

/** Il testo da cercare deve comparire una volta sola nella versione attuale del file. */
export function applica(attuale: string | null, modifiche: Modifica[]): string {
  const file = modifiche[0].file;
  let t = attuale;
  for (const m of modifiche) {
    if (!m.cerca) {
      if (t !== null) throw no(`Il file ${file} esiste già: serve indicare quale parte cambiare.`);
      t = `${m.sostituisci}\n`;
      continue;
    }
    if (t === null) throw no(`Il file ${file} non esiste.`);
    const adatta = (x: string) => (t!.includes('\r\n') ? x.replace(/\n/g, '\r\n') : x);
    const cerca = adatta(m.cerca), i = t.indexOf(cerca);
    if (i < 0) throw no(`In ${file} non trovo il punto da modificare: l’AI non l’ha riportato in modo esatto. Rifai la domanda nominando il file.`);
    if (t.indexOf(cerca, i + 1) >= 0) throw no(`In ${file} il punto da modificare compare più volte: chiedi di essere più preciso.`);
    t = t.slice(0, i) + adatta(m.sostituisci) + t.slice(i + cerca.length);
  }
  return t!;
}

function decodifica(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ''));
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); }
  catch { throw no('Questo file non è un testo modificabile.'); }
}
function codifica(t: string): string {
  const b = new TextEncoder().encode(t);
  let s = '';
  for (let i = 0; i < b.length; i += 8_192) s += String.fromCharCode(...b.subarray(i, i + 8_192));
  return btoa(s);
}

/** Ciò che il controllo ha stabilito: la scrittura riparte esattamente da lì. */
export type Controllata = { base: string; principale: string; partenza: string };
/** Legge i file com'erano nel commit di partenza e prepara i testi nuovi. Non scrive nulla. */
async function prepara({ base, partenza }: Controllata, modifiche: Modifica[]): Promise<{ f: string; sha?: string; testo: string }[]> {
  return Promise.all([...new Set(modifiche.map((m) => m.file))].map(async (f) => {
    const r = await github(`${base}/contents/${percorsoApi(f)}?ref=${partenza}`);
    if (!r.ok && r.status !== 404) throw no(`Non riesco a leggere ${f}.`, 502);
    const c = r.ok ? ((await r.json()) as { sha?: string; content?: string; encoding?: string }) : null;
    if (c && (c.encoding !== 'base64' || typeof c.content !== 'string')) throw no(`${f} non è un file modificabile.`);
    return { f, sha: c?.sha, testo: applica(c ? decodifica(c.content!) : null, modifiche.filter((m) => m.file === f)) };
  }));
}
/** Repo ammessa, ramo di partenza e ogni punto da cambiare trovato. Nulla viene scritto. */
export async function controlla(repo: string, modifiche: Modifica[]): Promise<Controllata> {
  const { base, principale } = await schedaAmmessa(repo);
  const rif = await github(`${base}/git/ref/heads/${percorsoApi(principale)}`);
  if (!rif.ok) throw no('Questa repo è vuota: serve prima un ramo principale.');
  const c = { base, principale, partenza: ((await rif.json()) as { object: { sha: string } }).object.sha };
  await prepara(c, modifiche);
  return c;
}

export async function apriPullRequest(c: Controllata, titolo: string, modifiche: Modifica[]): Promise<{ numero: number; url: string }> {
  const { base, principale, partenza } = c, file = [...new Set(modifiche.map((m) => m.file))];
  const permesso = (r: Response) => { if (r.status === 403 || r.status === 404) throw no('La chiave di GitHub non ha il permesso di scrivere in questa repo.', 403); };
  // Tutto viene controllato prima di scrivere qualsiasi cosa.
  const nuovi = await prepara(c, modifiche);

  const ramo = `gian-ai/${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${crypto.randomUUID().slice(0, 4)}`;
  const creato = await github(`${base}/git/refs`, { method: 'POST', corpo: { ref: `refs/heads/${ramo}`, sha: partenza } });
  permesso(creato);
  if (!creato.ok) throw no('GitHub non ha creato il ramo. Nulla è stato modificato.', 502);
  const interrotto = () => no(`GitHub si è fermato a metà. Il ramo principale è intatto; resta il ramo ${ramo}, che puoi cancellare.`, 502);
  try {
    // Uno alla volta: ogni commit parte dal precedente.
    for (const n of nuovi) {
      const r = await github(`${base}/contents/${percorsoApi(n.f)}`, { method: 'PUT', corpo: { message: `${titolo}\n\n[Altro: Gian AI]`, content: codifica(n.testo), branch: ramo, ...(n.sha ? { sha: n.sha } : {}) } });
      if (!r.ok) throw interrotto();
    }
    const pr = await github(`${base}/pulls`, { method: 'POST', corpo: { title: titolo, head: ramo, base: principale, body: `[Altro: Gian AI] Modifica proposta da un’AI e approvata dal proprietario prima dell’apertura.\n\nFile: ${file.map((f) => `\`${f}\``).join(', ')}\n\nNessuna prova eseguita: controllarla prima di unirla.` } });
    if (!pr.ok) throw interrotto();
    const p = (await pr.json()) as { number: number; html_url: string };
    return { numero: p.number, url: p.html_url };
  } catch (e) { throw e instanceof ErroreApi && e.codice === 'modifica' ? e : interrotto(); }
}
