import { ErroreApi } from './contesto';

/**
 * Lettura dei repository GitHub del proprietario. Solo richieste GET, con una chiave a sola lettura.
 * Non si registrano mai nomi, percorsi o contenuti: i repository possono essere privati.
 */
export type Repo = { nome: string; privato: boolean; descrizione: string; aggiornato: string };
export type Lettura = { fonti: string; file: string[]; pubblico: boolean };

const API = 'https://api.github.com';
/** Insieme a 5.000 caratteri di conversazione resta sotto gli 8.000 token/minuto di Groq. */
export const MAX_FONTI = 9_000;
/** 10 richieste per rotta: accesso, visibilità, albero, commit, PR, ricerca e al massimo 4 file. */
const MAX_FILE = 4;
const NOME = /^[\w.-]{1,100}$/;

const ESCLUSI = /(^|\/)(node_modules|dist|build|vendor|\.git|Pods)\/|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|composer\.lock|Podfile\.lock)$|\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|gz|mp[34]|m4a|wav|mov|woff2?|ttf|otf|stl|3mf|obj|glb|sqlite|db|min\.js|map|jar|keystore|docx|xlsx)$/i;
const RISERVATI = /(^|\/)(\.env(?!\.example$)[^/]*|\.npmrc|\.netrc|id_(rsa|ed25519)[^/]*|credentials[^/]*|secrets?\.[^/]+|google-services\.json|GoogleService-Info\.plist)$|\.(pem|key|p8|p12|pfx|jks|mobileprovision)$/i;
const SEGRETI = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)|\b(gh[pousr]_\w{20,}|github_pat_\w{20,}|sk-[\w-]{20,}|gsk_\w{20,}|sb_secret_[\w-]{10,}|AIza[\w-]{30,}|AKIA[A-Z0-9]{16}|xox[abpr]-[\w-]{10,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]+)/g;
const VUOTE = new Set('alla alle allo anche come cosa cosi dalla dalle dammi delle dello della dentro dimmi dove esiste fatto file funziona github guarda leggi mostra nella nelle nello parla perche progetto quale quali quando quanto questa questo repo repository sono spiega spiegami stato sulla tutti tutte tutto'.split(' '));

export const senzaSegreti = (t: string) => t.replace(SEGRETI, '[segreto nascosto]');
export const leggibile = (p: string) => !ESCLUSI.test(p) && !RISERVATI.test(p);

export const githubAttivo = (env: Record<string, string | undefined> = process.env) => Boolean(env.GITHUB_TOKEN_LETTURA);

async function leggi(percorso: string, grezzo = false): Promise<Response> {
  const chiave = process.env.GITHUB_TOKEN_LETTURA;
  if (!chiave) throw new ErroreApi(503, 'github', 'GitHub non è ancora collegato.');
  let r: Response;
  try {
    r = await fetch(`${API}${percorso}`, {
      headers: { authorization: `Bearer ${chiave}`, accept: grezzo ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'gian-ai' },
      signal: AbortSignal.timeout(10_000),
    });
  } catch { throw new ErroreApi(502, 'github', 'GitHub non risponde. Riprova.'); }
  if (r.status === 401) throw new ErroreApi(502, 'github', 'La chiave di GitHub è scaduta o non valida: va rinnovata.');
  if (r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')) throw new ErroreApi(429, 'github', 'GitHub ha raggiunto il limite di richieste. Riprova tra qualche minuto.');
  return r;
}
/** Le parti accessorie possono mancare senza bloccare la risposta. */
const facoltativo = async (percorso: string): Promise<any> => {
  try { const r = await leggi(percorso); return r.ok ? await r.json() : null; } catch { return null; }
};

export async function elencaRepo(): Promise<Repo[]> {
  const r = await leggi('/user/repos?per_page=100&sort=pushed&affiliation=owner');
  if (!r.ok) throw new ErroreApi(502, 'github', 'Non riesco a leggere l’elenco dei repository.');
  return ((await r.json()) as any[]).map((x) => ({ nome: x.full_name, privato: Boolean(x.private), descrizione: x.description ?? '', aggiornato: String(x.pushed_at ?? '').slice(0, 10) }));
}

export function parole(domanda: string): string[] {
  const t = domanda.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return [...new Set(t.match(/[a-z0-9_]{4,}/g) ?? [])].filter((p) => !VUOTE.has(p)).slice(0, 12);
}

/** File citati nella domanda, poi quelli trovati dalla ricerca, poi i nomi affini, infine i documenti di base. */
export function scegliFile(percorsi: string[], domanda: string, trovati: string[] = []): string[] {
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
    .sort((a, b) => b.v - a.v || a.p.length - b.p.length).slice(0, MAX_FILE).map((x) => x.p);
}

export async function leggiRepo(repo: string, domanda: string): Promise<Lettura> {
  const [proprietario, nome, altro] = repo.split('/');
  if (altro !== undefined || !NOME.test(proprietario ?? '') || !NOME.test(nome ?? '') || /^\.+$/.test(proprietario) || /^\.+$/.test(nome)) throw new ErroreApi(400, 'formato', 'Repository non valido.');
  const base = `/repos/${proprietario}/${nome}`;
  const termini = parole(domanda).slice(0, 3);
  const [scheda, albero, commit, pr, ricerca] = await Promise.all([
    facoltativo(base),
    leggi(`${base}/git/trees/HEAD?recursive=1`),
    facoltativo(`${base}/commits?per_page=6`),
    facoltativo(`${base}/pulls?state=open&per_page=10`),
    termini.length ? facoltativo(`/search/code?per_page=10&q=${encodeURIComponent(`${termini.join(' OR ')} repo:${repo}`)}`) : null,
  ]);
  // Nel dubbio si considera privato.
  const pubblico = scheda?.private === false;
  if (albero.status === 409) return { fonti: `Repository ${repo}: è vuoto.`, file: [], pubblico };
  if (!albero.ok) throw new ErroreApi(404, 'github', 'Non trovo questo repository, o la chiave non può leggerlo.');
  const a = (await albero.json()) as { tree: { path: string; type: string; size?: number }[] };
  const percorsi = a.tree.filter((x) => x.type === 'blob' && (x.size ?? 0) < 200_000 && leggibile(x.path)).map((x) => x.path);
  const scelti = scegliFile(percorsi, domanda, (ricerca?.items ?? []).map((x: any) => x.path));

  const riga = (t: unknown) => String(t ?? '').split('\n')[0].slice(0, 120);
  const testa = [
    `Repository ${repo}, ramo principale. File leggibili: ${percorsi.length}.`,
    `Ultimi commit:\n${(commit ?? []).map((c: any) => `- ${String(c.commit?.author?.date ?? '').slice(0, 10)} ${riga(c.commit?.message)}`).join('\n') || '- non disponibili'}`,
    `Pull request aperte:\n${pr ? pr.map((p: any) => `- #${p.number} ${riga(p.title)}`).join('\n') || '- nessuna' : '- non disponibili'}`,
    `Elenco parziale dei file:\n${percorsi.slice().sort((x, y) => x.split('/').length - y.split('/').length).join('\n').slice(0, 1_500)}`,
  ].join('\n\n').slice(0, 3_800);

  const letti = (await Promise.all(scelti.map(async (p) => {
    try {
      const r = await leggi(`${base}/contents/${p.split('/').map(encodeURIComponent).join('/')}`, true);
      return r.ok ? { p, testo: await r.text() } : null;
    } catch { return null; }
  }))).filter((x) => x !== null);

  let resto = MAX_FONTI - testa.length - 100;
  const pezzi: string[] = [];
  letti.forEach((f, i) => {
    const parte = Math.floor(resto / (letti.length - i)) - f.p.length - 60;
    if (parte < 200) return;
    const pulito = senzaSegreti(f.testo);
    const t = `--- File ${f.p}${pulito.length > parte ? ' (solo l’inizio)' : ''}\n${pulito.slice(0, parte)}`;
    pezzi.push(t); resto -= t.length + 2;
  });
  return { fonti: senzaSegreti([testa, ...pezzi].join('\n\n')).slice(0, MAX_FONTI), file: letti.map((f) => f.p), pubblico };
}

export async function riassumiRepo(): Promise<Lettura> {
  const r = await elencaRepo();
  const righe = r.map((x) => `- ${x.nome} (${x.privato ? 'privato' : 'pubblico'}, ultimo aggiornamento ${x.aggiornato})${x.descrizione ? `: ${x.descrizione.slice(0, 90)}` : ''}`);
  return { fonti: senzaSegreti(`Repository GitHub dell’utente (${r.length}${r.length === 100 ? ', i 100 più recenti' : ''}). Per il contenuto di uno serve che l’utente lo scelga.\n${righe.join('\n')}`).slice(0, MAX_FONTI), file: [], pubblico: false };
}
