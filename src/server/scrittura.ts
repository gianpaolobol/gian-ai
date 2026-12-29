import type { Modifica } from '@/lib/modifiche';
import { ErroreApi, legaApprovazione } from './contesto';
import { github, leggibile, perId, schedaAmmessa } from './github';
import { insieme } from './insieme';
import { improntaDi } from './tappa';

/**
 * Applica una modifica approvata dal proprietario: sempre su un ramo nuovo e con una pull request.
 * Non scrive mai sul ramo principale, non unisce e non cancella.
 */
/** In due richieste dell'app. Controllo: accesso, turno, legame letto, scheda, ramo, PR già aperta, due letture, legame scritto, fine = 10. Scrittura: accesso, turno, scheda, due letture, ramo, due file, PR, fine = 10; se il ramo c'è già: accesso, turno, scheda, due letture, ramo, PR, ramo, fine = 9. */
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

export type Aperta = { numero: number; url: string };
/** Ciò che il controllo ha stabilito: la scrittura riparte esattamente da lì. */
export type Controllata = { /** Il nome può passare a un'altra repo e una repo a un'altra persona: si rileggono tutti e due. */ id: number; di: string; base: string; principale: string; partenza: string; ramo: string; /** Questa approvazione aveva già aperto la sua pull request. */ aperta?: Aperta };
const ALTRA = () => no('Questa proposta era per un’altra repo con lo stesso nome. Non ho letto né cambiato nulla: rifai la domanda.', 409);
/**
 * Il nome del ramo dipende solo da che cosa è stato approvato: persona, repo, modifiche e proposta, cioè il messaggio salvato in cronologia. Rifacendo il controllo dopo una risposta persa, una
 * scadenza o da un'altra scheda si ottiene lo stesso ramo, GitHub ne crea uno solo e la pull request resta una.
 */
const ramoDi = async (utente: string, id: number, modifiche: Modifica[], approvazione: number) => `gian-ai/${[...atob(await improntaDi([utente, id, modifiche, approvazione]))].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').slice(0, 24)}`;
async function giaAperta(id: number, di: string, ramo: string): Promise<Aperta | null> {
  const r = await github(`${perId(id)}/pulls?state=all&per_page=1&head=${encodeURIComponent(`${di}:${ramo}`)}`);
  if (!r.ok) throw no('GitHub non risponde alla richiesta delle pull request. Riprova.', 502);
  const p = ((await r.json()) as { number: number; html_url: string }[])[0]; return p ? { numero: p.number, url: p.html_url } : null;
}
/** Legge i file com'erano nel commit di partenza e prepara i testi nuovi. Non scrive nulla. */
async function prepara({ id, partenza }: Pick<Controllata, 'id' | 'partenza'>, modifiche: Modifica[]): Promise<{ f: string; sha?: string; testo: string }[]> {
  return insieme([...new Set(modifiche.map((m) => m.file))].map(async (f) => {
    const r = await github(`${perId(id)}/contents/${percorsoApi(f)}?ref=${partenza}`);
    if (!r.ok && r.status !== 404) throw no(`Non riesco a leggere ${f}.`, 502);
    const c = r.ok ? ((await r.json()) as { sha?: string; content?: string; encoding?: string }) : null;
    if (c && (c.encoding !== 'base64' || typeof c.content !== 'string')) throw no(`${f} non è un file modificabile.`);
    return { f, sha: c?.sha, testo: applica(c ? decodifica(c.content!) : null, modifiche.filter((m) => m.file === f)) };
  }));
}
/**
 * Repo ammessa, ramo di partenza e ogni punto da cambiare trovato. Su GitHub non si scrive nulla. La prima volta che riesce, la proposta si lega nel database a
 * quella repo (ID e proprietario) e a quel commit: ogni controllo dopo, anche da un'altra scheda o dopo giorni, riparte da lì e non si sposta mai su un'altra.
 * `letta` = l'ID della repo da cui è nata la proposta, finché l'app lo ricorda.
 */
export async function controlla(utente: string, repo: string, modifiche: Modifica[], approvazione: number, letta?: number): Promise<Controllata> {
  const impronta = await improntaDi([repo, modifiche]), nota = await legaApprovazione(utente, approvazione, impronta, repo, null) as Controllata | null;
  const ora = await schedaAmmessa(repo), { id, di, base } = ora, ramo = await ramoDi(utente, id, modifiche, approvazione);
  // Stesso nome non vuol dire stessa repo: con una differenza ci si ferma qui, prima di chiedere altro.
  const stessa = (c: Controllata) => { if (c.id !== id || c.di !== di || c.base !== base || c.ramo !== ramo || typeof c.partenza !== 'string' || !c.partenza || typeof c.principale !== 'string') throw ALTRA(); return c; };
  if (letta !== undefined && letta !== id) throw ALTRA(); if (nota) stessa(nota);
  // L'ultimo commit del ramo principale, se non è già deciso, e se questa approvazione è già arrivata fino in fondo: allora il file può essere già cambiato, e non si controlla altro.
  const [rif, aperta] = await insieme([nota ? null : github(`${perId(id)}/commits?per_page=1`), giaAperta(id, di, ramo)]);
  if (aperta) return { id, di, base, principale: ora.principale, partenza: '', ramo, aperta };
  const partenza = nota ? nota.partenza : rif?.ok ? ((await rif.json()) as { sha?: unknown }[])[0]?.sha : null;
  if (typeof partenza !== 'string') throw no('Questa repo è vuota: serve prima un ramo principale.');
  const c: Controllata = { id, di, base, principale: nota?.principale ?? ora.principale, partenza, ramo };
  await prepara(c, modifiche);
  // Se nel frattempo l'ha legata un'altra scheda vale il suo legame, purché sia la stessa repo.
  return nota ? c : stessa(await legaApprovazione(utente, approvazione, impronta, repo, c) as Controllata);
}

export async function apriPullRequest(repo: string, c: Controllata, titolo: string, modifiche: Modifica[]): Promise<Aperta> {
  const base = perId(c.id), { principale, partenza, ramo } = c, file = [...new Set(modifiche.map((m) => m.file))];
  const permesso = (r: Response) => { if (r.status === 403 || r.status === 404) throw no('La chiave di GitHub non ha il permesso di scrivere in questa repo.', 403); };
  // Il controllo può avere dieci minuti: la repo dev'essere ancora ammessa ed essere proprio quella, prima di leggere o scrivere altro.
  const ora = await schedaAmmessa(repo);
  if (ora.id !== c.id || ora.di !== c.di || ora.base !== c.base) throw no('Questa repo è cambiata dopo il controllo. Nulla è stato modificato.', 409);

  if (c.aperta) return c.aperta;

  // I testi si rileggono dallo stesso commit già controllato, che non può cambiare: intanto si crea il ramo.
  const [ref, esito] = await insieme([
    github(`${base}/git/refs`, { method: 'POST', corpo: { ref: `refs/heads/${ramo}`, sha: partenza } }).then((r) => ({ r }), (errore: unknown) => ({ errore })),
    prepara(c, modifiche).then((nuovi) => ({ nuovi }), (errore: unknown) => ({ errore })),
  ]);
  // Senza risposta non si sa se il ramo c'è: ripetendo con lo stesso controllo si scopre.
  if ('errore' in ref) throw ref.errore;
  const creato = ref.r; permesso(creato);
  if (creato.status === 422) {
    // Il ramo c'è già? Lo si chiede, invece di fidarsi delle parole dell'errore. Se c'è, la stessa approvazione è già arrivata, qui o a un altro server: si riporta la sua pull request e non si scrive nulla.
    const aperta = await giaAperta(c.id, c.di, ramo); if (aperta) return aperta;
    if ((await github(`${base}/git/ref/heads/${ramo}`)).ok) throw new ErroreApi(409, 'in_corso', `Questa approvazione è già partita ma la pull request non risulta ancora. Se non compare è rimasto solo il ramo ${ramo}: cancellalo su GitHub e premi di nuovo Approva.`);
  }
  if (!creato.ok) throw no('GitHub non ha creato il ramo. Nulla è stato modificato.', 502);
  const interrotto = () => new ErroreApi(502, 'interrotto', `GitHub si è fermato a metà. Il ramo principale è intatto; resta il ramo ${ramo}, che puoi cancellare.`);
  if ('errore' in esito) throw interrotto();
  const { nuovi } = esito;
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
  } catch { throw interrotto(); }
}
