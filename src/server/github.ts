import { senzaSegreti } from '@/lib/segreti';
import { ELENCO_REPO, esigiGithub, githubAcceso } from './connettore';
import { ErroreApi } from './contesto';
import { insieme, intera } from './insieme';

export { senzaSegreti };

/**
 * Lettura dei repository GitHub del proprietario. Qui si legge soltanto: la scrittura sta in `scrittura.ts`.
 * Non si registrano mai nomi, percorsi o contenuti: i repository possono essere privati.
 */
export type Repo = { nome: string; privato: boolean; descrizione: string; aggiornato: string };
export type Lettura = { fonti: string; file: string[]; /** L'ID della repo letta: una proposta nata da qui vale solo per lei. */ id?: number };

const API = 'https://api.github.com';
/** Insieme a 5.000 caratteri di conversazione resta sotto gli 8.000 token/minuto di Groq. */
export const MAX_FONTI = 9_000;
/**
 * Due letture insieme, ognuna con le sue dieci richieste. File: accesso, turno, scheda, albero, ricerca, al massimo 4 file, fine = 10.
 * Storia: accesso, turno, scheda, commit, PR, fine = 6.
 */
const MAX_FILE = 4;
const NOME = /^[\w.-]{1,100}$/;

const ESCLUSI = /(^|\/)(node_modules|dist|build|vendor|\.git|Pods)\/|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|composer\.lock|Podfile\.lock)$|\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|gz|mp[34]|m4a|wav|mov|woff2?|ttf|otf|stl|3mf|obj|glb|sqlite|db|min\.js|map|jar|keystore|docx|xlsx)$/i;
const RISERVATI = /(^|\/)(\.env(?!\.example$)[^/]*|\.npmrc|\.netrc|id_(rsa|ed25519)[^/]*|credentials[^/]*|secrets?\.[^/]+|google-services\.json|GoogleService-Info\.plist)$|\.(pem|key|p8|p12|pfx|jks|mobileprovision)$/i;
const VUOTE = new Set('alla alle allo anche come cosa cosi dalla dalle dammi delle dello della dentro dimmi dove esiste fatto file funziona github guarda leggi mostra nella nelle nello parla perche progetto quale quali quando quanto questa questo repo repository sono spiega spiegami stato sulla tutti tutte tutto'.split(' '));

export const leggibile = (p: string) => !ESCLUSI.test(p) && !RISERVATI.test(p);

/**
 * Repository ammessi, per ID numerico: il nome può cambiare, l'ID no. Elenco vuoto = nessuno.
 * Serve anche con una chiave ristretta, perché GitHub lascia sempre leggere ogni repository pubblico.
 * La parola «tutte» al posto degli ID ammette ogni repo del proprietario, anche futura: mai quelle di altri.
 */
export const ammessi = (env: Record<string, string | undefined> = process.env) => new Set((env.GITHUB_REPO_AMMESSI ?? '').split(',').map((x) => x.trim()).filter((x) => /^\d+$/.test(x)));
/** La repo pubblica di Gian AI: contiene il workflow che pubblica, e il suo proprietario è l'unico ammesso. */
export const CENTRALE = process.env.GITHUB_REPO_CENTRALE || 'gianpaolobol/gian-ai';
/** Sta nella descrizione delle repo create da qui: le collega da sole, senza toccare la configurazione. */
export const MARCHIO = 'Creata con Gian AI';
const tutte = (env: Record<string, string | undefined> = process.env) => env.GITHUB_REPO_AMMESSI?.trim().toLowerCase() === 'tutte';
const PROPRIETARIO = CENTRALE.split('/')[0].toLowerCase();
type Scheda = { id: number; default_branch: string; private?: boolean; description?: string | null; owner?: { login?: unknown } };
/**
 * Due condizioni insieme: la repo è del proprietario, e il proprietario l'ha ammessa con «tutte», con il suo ID o creandola da qui. Un ID da solo non basta:
 * resta lo stesso quando una repo passa a un'altra persona. Se GitHub non dice di chi è, vale come un no.
 */
const ammessa = (x: Scheda) => typeof x.owner?.login === 'string' && x.owner.login.toLowerCase() === PROPRIETARIO && Number.isSafeInteger(x.id) && x.id > 0
  && (tutte() || ammessi().has(String(x.id)) || Boolean(x.description?.endsWith(MARCHIO)));
export const githubAttivo = (env: Record<string, string | undefined> = process.env) => githubAcceso(env) && Boolean(env.GITHUB_TOKEN_REPO) && (tutte(env) || ammessi(env).size > 0);

/** Il nome serve solo a risolvere la scheda. Nessun ripiego sul nome dopo il controllo. */
export const perId = (id: number) => `/repositories/${id}`;

/** Da aspettare prima di chiedere qualunque altra cosa di quella repo, anche solo i nomi dei file o dei commit. Vale anche con «tutte». */
export async function schedaAmmessa(repo: string): Promise<{ id: number; di: string; base: string; principale: string; privata: boolean }> {
  const base = baseRepo(repo), r = await github(base), x = r.ok ? ((await r.json()) as Scheda) : null;
  if (!x || !ammessa(x)) throw new ErroreApi(403, 'github', 'Questa repo non è fra quelle collegate a Gian AI.');
  return { id: x.id, di: PROPRIETARIO, base, principale: x.default_branch, privata: x.private !== false };
}

export async function github(percorso: string, o: { grezzo?: boolean; method?: 'GET' | 'POST' | 'PUT'; corpo?: object } = {}): Promise<Response> {
  esigiGithub();
  const chiave = process.env.GITHUB_TOKEN_REPO;
  if (!chiave) throw new ErroreApi(503, 'github', 'GitHub non è ancora collegato.');
  let r: Response;
  try {
    const signal = AbortSignal.timeout(10_000);
    r = await intera(await fetch(`${API}${percorso}`, {
      method: o.method ?? 'GET',
      body: o.corpo && JSON.stringify(o.corpo),
      headers: { ...(o.corpo ? { 'content-type': 'application/json' } : {}), authorization: `Bearer ${chiave}`, accept: o.grezzo ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'gian-ai' },
      // Una repo rinominata o passata ad altri risponde con un rinvio: non si segue, non è più quella ammessa.
      redirect: 'manual', signal,
    }), signal);
  } catch { throw new ErroreApi(502, 'github', 'GitHub non risponde. Riprova.'); }
  if (r.status === 401) throw new ErroreApi(502, 'github', 'La chiave di GitHub è scaduta o non valida: va rinnovata.');
  if (r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')) throw new ErroreApi(429, 'github', 'GitHub ha raggiunto il limite di richieste. Riprova tra qualche minuto.');
  return r;
}
/**
 * Chi è la repo e qual è la sua ultima versione, in una risposta sola: con due richieste per nome, in mezzo il nome potrebbe passare a un'altra repo e il
 * commit sarebbe il suo. Il commit è l'impronta del contenuto: chi poi lo chiede per nome a un'altra repo o trova lo stesso contenuto o non trova nulla.
 */
export async function versioneAmmessa(repo: string): Promise<{ commit: string; privata: boolean }> {
  const [, , di, nome] = baseRepo(repo).split('/');
  const r = await github('/graphql', { method: 'POST', corpo: { query: 'query Versione($di:String!,$nome:String!){repository(owner:$di,name:$nome,followRenames:false){databaseId isPrivate description owner{login} defaultBranchRef{target{oid}}}}', variables: { di, nome } } });
  const v = r.ok ? ((await r.json().catch(() => null)) as any) : null, x = v?.errors ? null : v?.data?.repository;
  if (!x || !ammessa({ id: x.databaseId, private: x.isPrivate, description: x.description, owner: x.owner, default_branch: '' })) throw new ErroreApi(403, 'github', 'Questa repo non è fra quelle collegate a Gian AI, oppure GitHub non la mostra.');
  const commit = String(x.defaultBranchRef?.target?.oid ?? '');
  return { commit: /^[0-9a-f]{40}$/.test(commit) ? commit : '', privata: x.isPrivate !== false };
}
/** Le parti accessorie possono mancare senza bloccare la risposta. */
const facoltativo = async (percorso: string): Promise<any> => {
  try { const r = await github(percorso); return r.ok ? await r.json() : null; } catch { return null; }
};

export async function elencaRepo(): Promise<Repo[]> {
  const r = await github('/user/repos?per_page=100&sort=pushed&affiliation=owner');
  if (!r.ok) throw new ErroreApi(502, 'github', 'Non riesco a leggere l’elenco dei repository.');
  return ((await r.json()) as any[]).filter(ammessa).map((x) => ({ nome: x.full_name, privato: Boolean(x.private), descrizione: x.description ?? '', aggiornato: String(x.pushed_at ?? '').slice(0, 10) }));
}

const CARTELLE = /\b(cartell[ae]|sottocartell[ae]|director(y|ies)|struttur[ae])\b/i;
/**
 * Le cartelle principali di tutte le repo in una richiesta sola: una per repo supererebbe le dieci consentite. Identità, proprietario e contenuto arrivano nella
 * stessa risposta, quindi un nome passato ad altri in mezzo non cambia nulla. Se GitHub non risponde bene resta l'elenco di sempre.
 */
async function cartelleRepo(): Promise<(Repo & { cartelle: string[] | null })[] | null> {
  // Con un elenco ristretto la domanda porterebbe qui anche le cartelle di repo non ammesse, prima di scartarle: si resta all'elenco.
  if (!tutte()) return null;
  const r = await github('/graphql', { method: 'POST', corpo: { query: 'query Cartelle($di:String!){repositoryOwner(login:$di){repositories(first:100,ownerAffiliations:OWNER,orderBy:{field:PUSHED_AT,direction:DESC}){nodes{databaseId nameWithOwner isPrivate description pushedAt owner{login} object(expression:"HEAD:"){... on Tree{entries{name type}}}}}}}', variables: { di: PROPRIETARIO } } });
  const v = r.ok ? ((await r.json().catch(() => null)) as any) : null, nodi = v?.errors ? null : v?.data?.repositoryOwner?.repositories?.nodes;
  if (!Array.isArray(nodi)) return null;
  return nodi.filter((x) => x && typeof x.nameWithOwner === 'string' && ammessa({ id: x.databaseId, private: x.isPrivate, description: x.description, owner: x.owner, default_branch: '' })).map((x) => ({
    nome: x.nameWithOwner, privato: x.isPrivate !== false, descrizione: x.description ?? '', aggiornato: String(x.pushedAt ?? '').slice(0, 10),
    cartelle: Array.isArray(x.object?.entries) ? x.object.entries.filter((e: any) => e?.type === 'tree' && typeof e.name === 'string').map((e: any) => e.name) : null,
  }));
}

export function parole(domanda: string): string[] {
  const t = domanda.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return [...new Set(t.match(/[a-z0-9_]{4,}/g) ?? [])].filter((p) => !VUOTE.has(p)).slice(0, 12);
}

/** File citati nella domanda, poi quelli trovati dalla ricerca, poi i nomi affini, infine i documenti di base. */
export function scegliFile(percorsi: string[], domanda: string, trovati: string[] = [], massimo = MAX_FILE): string[] {
  const chiavi = parole(domanda);
  const basso = domanda.toLowerCase();
  const voto = (p: string) => {
    const l = p.toLowerCase(), nome = l.split('/').at(-1)!;
    let v = 0;
    if (nome.includes('.') && basso.includes(nome)) v += 100;
    if (basso.includes(l)) v += 100;
    if (trovati.includes(p)) v += 12;
    for (const k of chiavi) if (l.includes(k)) v += nome.includes(k) ? 10 : 5;
    if (l === 'stato.md') v += 9;
    else if (l === 'readme.md') v += 8;
    else if (l === 'package.json') v += 1;
    return v;
  };
  return percorsi.filter(leggibile).map((p) => ({ p, v: voto(p) })).filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v || a.p.length - b.p.length).slice(0, massimo).map((x) => x.p);
}

/** Se restano posti e la repo è piccola si aprono anche i file brevi: la ricerca di GitHub può non averli indicizzati. */
export function completa(scelti: string[], file: { path: string; size?: number }[], massimo: number): string[] {
  if (file.length > 30) return scelti;
  const altri = file.filter((x) => !scelti.includes(x.path) && (x.size ?? 0) > 0 && (x.size ?? 0) <= 3_000).sort((a, b) => (a.size ?? 0) - (b.size ?? 0));
  return [...scelti, ...altri.map((x) => x.path)].slice(0, massimo);
}

export function baseRepo(repo: string): string {
  const [proprietario, nome, altro] = repo.split('/');
  if (altro !== undefined || !NOME.test(proprietario ?? '') || !NOME.test(nome ?? '') || /^\.+$/.test(proprietario) || /^\.+$/.test(nome)) throw new ErroreApi(400, 'formato', 'Repository non valido.');
  return `/repos/${proprietario}/${nome}`;
}

/** Per una modifica servono meno file ma più testo di ciascuno. */
export const chiedeModifica = (t: string) => /\b(modific|corregg|aggiung|aggiorn|cambi|sostitui|togli|rimuov|riscriv|sistem|rinomin|crea|inserisc|scriv)[a-zàèéìòù]*/i.test(t);

/** La parte del file con più parole della domanda, a righe intere; di norma l'inizio. */
export function finestra(testo: string, spazio: number, chiavi: string[]): { testo: string; intero: boolean; inizio: number } {
  if (testo.length <= spazio) return { testo, intero: true, inizio: 0 };
  const basso = testo.toLowerCase();
  let migliore = 0, punti = 0;
  for (let i = 0; i < testo.length; i += Math.max(200, Math.floor(spazio / 3))) {
    const pezzo = basso.slice(i, i + spazio);
    const v = chiavi.filter((k) => pezzo.includes(k)).length;
    if (v > punti) { punti = v; migliore = i; }
  }
  const inizio = migliore ? testo.lastIndexOf('\n', migliore) + 1 : 0;
  const fine = testo.lastIndexOf('\n', inizio + spazio);
  return { testo: testo.slice(inizio, fine > inizio ? fine : inizio + spazio), intero: false, inizio };
}

/** Lo spazio riservato agli ultimi commit e alle PR, che arrivano da un'altra richiesta. */
const MAX_STORIA = 1_400;
const riga = (t: unknown) => String(t ?? '').split('\n')[0].slice(0, 120);
export async function leggiStoria(repo: string): Promise<{ fonti: string }> {
  const { id } = await schedaAmmessa(repo), base = perId(id), [commit, pr] = await insieme([facoltativo(`${base}/commits?per_page=6`), facoltativo(`${base}/pulls?state=open&per_page=10`)]);
  return { fonti: senzaSegreti([
    `Ultimi commit:\n${(commit ?? []).map((c: any) => `- ${String(c.commit?.author?.date ?? '').slice(0, 10)} ${riga(c.commit?.message)}`).join('\n') || '- non disponibili'}`,
    `Pull request aperte:\n${pr ? pr.map((p: any) => `- #${p.number} ${riga(p.title)}`).join('\n') || '- nessuna' : '- non disponibili'}`,
  ].join('\n\n')).slice(0, MAX_STORIA) };
}

export async function leggiFile(repo: string, domanda: string): Promise<Lettura> {
  const modifica = chiedeModifica(domanda), termini = parole(domanda).slice(0, 3);
  const { id } = await schedaAmmessa(repo), base = perId(id);
  const [albero, ricerca] = await insieme([
    github(`${base}/git/trees/HEAD?recursive=1`),
    termini.length ? facoltativo(`/search/code?per_page=10&q=${encodeURIComponent(`${termini.join(' OR ')} repo:${repo}`)}`) : null,
  ]);
  if (albero.status === 409) return { fonti: `Repository ${repo}: è vuoto.`, file: [], id };
  if (!albero.ok) throw new ErroreApi(404, 'github', 'Non trovo questo repository, o la chiave non può leggerlo.');
  const a = (await albero.json()) as { tree: { path: string; type: string; size?: number }[] };
  const validi = a.tree.filter((x) => x.type === 'blob' && (x.size ?? 0) < 200_000 && leggibile(x.path));
  const percorsi = validi.map((x) => x.path), leggibili = percorsi.length;
  const massimo = modifica ? 2 : MAX_FILE;
  const scelti = completa(scegliFile(percorsi, domanda, (ricerca?.items ?? []).filter((x: any) => x?.repository?.id === id).map((x: any) => x.path), massimo), validi, massimo);
  const testa = [
    `Repository ${repo}, ramo principale. File leggibili: ${leggibili}.`,
    `Elenco parziale dei file:\n${percorsi.slice().sort((x, y) => x.split('/').length - y.split('/').length).join('\n').slice(0, modifica ? 700 : 1_500)}`,
  ].join('\n\n');

  const letti = (await insieme(scelti.map(async (p) => {
    try {
      const r = await github(`${base}/contents/${p.split('/').map(encodeURIComponent).join('/')}`, { grezzo: true });
      return r.ok ? { p, testo: await r.text() } : null;
    } catch { return null; }
  }))).filter((x) => x !== null);

  const chiusi = leggibili - letti.length;
  const avviso = `File aperti: ${letti.map((f) => f.p).join(', ') || 'nessuno'}. ${chiusi ? `Altri ${chiusi} file NON sono stati aperti: di quelli conosci solo il nome.` : 'Sono tutti i file leggibili.'}`;
  const spazio = MAX_FONTI - MAX_STORIA - 2;
  let resto = spazio - testa.length - avviso.length - 100;
  const pezzi: string[] = [];
  letti.forEach((f, i) => {
    const parte = Math.floor(resto / (letti.length - i)) - f.p.length - 60;
    if (parte < 200) return;
    const pulito = senzaSegreti(f.testo);
    const v = finestra(pulito, parte, parole(domanda));
    const t = `--- File ${f.p}${v.intero ? '' : v.inizio ? ' (solo una parte, dal mezzo)' : ' (solo l’inizio)'}\n${v.testo}`;
    pezzi.push(t); resto -= t.length + 2;
  });
  return { fonti: senzaSegreti([avviso, testa, ...pezzi].join('\n\n')).slice(0, spazio), file: letti.map((f) => f.p), id };
}

export async function riassumiRepo(domanda = ''): Promise<Lettura> {
  const conCartelle = CARTELLE.test(domanda) ? await cartelleRepo() : null;
  const r = conCartelle ?? (await elencaRepo()).map((x) => ({ ...x, cartelle: null as string[] | null }));
  // Con le cartelle si lasciano fuori le descrizioni: insieme non ci starebbero.
  const righe = r.map((x) => `- ${x.nome} (${x.privato ? 'privato' : 'pubblico'}${conCartelle ? '' : `, ultimo aggiornamento ${x.aggiornato}`})${x.cartelle ? `: ${x.cartelle.join(', ') || 'nessuna cartella'}` : x.descrizione && !conCartelle ? `: ${x.descrizione.slice(0, 90)}` : ''}`);
  let testo = `${ELENCO_REPO} (${r.length}${r.length === 100 ? ', le 100 più recenti' : ''})${conCartelle ? ', con le cartelle principali di ognuna' : ''}. Per i file di una serve che l’utente la nomini o la scelga.`, messe = 0;
  for (const x of righe) { if (testo.length + x.length + 1 > MAX_FONTI - 80) break; testo += `\n${x}`; messe++; }
  if (messe < righe.length) testo += `\n(Altre ${righe.length - messe} repo non ci stanno: dillo.)`;
  return { fonti: senzaSegreti(testo), file: [] };
}
