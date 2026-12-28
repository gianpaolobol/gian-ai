import { insieme, intera } from './insieme';

/**
 * Banche dati pubbliche e gratuite, interrogate direttamente: niente chiavi e nessun credito dei motori.
 * Provate dal vivo il 26/12/2026 (ramo `prova/fonti`). Una fonte = una richiesta esterna. Se ne aggiunge una solo dopo averla provata.
 * Chi blocca i programmi (Gallica, Gutendex, DOAB, Catalogo dei beni culturali) non si aggira: passa dal motore, con i `domini` del tema.
 */
export type Voce = { titolo: string; url: string; testo: string };
type Fonte = { id: string; se?: RegExp; /** Nome della variabile con la chiave: senza, la fonte resta spenta. Va solo nell'intestazione, mai nell'indirizzo. */ chiave?: string; intestazione?: string; url(q: string, testo: string): string; leggi(c: any): (Voce | null)[] };
export type Tema = { id: string; quando: RegExp; togli: RegExp; fonti: Fonte[]; domini?: string[] };

const e = encodeURIComponent;
const uno = (v: unknown): string => (Array.isArray(v) ? v.map(uno).join(', ') : typeof v === 'string' || typeof v === 'number' ? String(v) : '');
export const pulisci = (v: unknown, n = 500) => uno(v).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&(nbsp|#160);/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&[a-z]+;|&#\d+;/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const voce = (titolo: unknown, url: unknown, ...testo: unknown[]): Voce | null => {
  const t = pulisci(titolo, 160);
  return t && typeof url === 'string' && /^https?:\/\/[^\s"<>]+$/.test(url) ? { titolo: t, url, testo: testo.map((x) => pulisci(x)).filter(Boolean).join(' · ') } : null;
};
const righe = (v: unknown): any[] => (Array.isArray(v) ? v : []);

const archivio = (id: string, filtro: string): Fonte => ({
  id, url: (q) => `https://archive.org/advancedsearch.php?q=${e(`(title:(${q}) OR creator:(${q}) OR subject:(${q})) AND ${filtro}`)}${['identifier', 'title', 'creator', 'year', 'language', 'description'].map((c) => `&fl[]=${c}`).join('')}&rows=4&output=json`,
  leggi: (c) => righe(c?.response?.docs).map((d) => voce(d.title, `https://archive.org/details/${d.identifier}`, d.creator, d.year, d.language, pulisci(d.description, 250))),
});
const ckan = (id: string, base: string, pagina: (d: any) => string, se?: RegExp): Fonte => ({
  id, se, url: (q) => `${base}/api/3/action/package_search?q=${e(q)}&rows=4`,
  leggi: (c) => righe(c?.result?.results).map((d) => voce(d.title, pagina(d), d.organization?.title, pulisci(d.notes, 300))),
});

/** In ordine: vince il primo tema riconosciuto. */
export const TEMI: Tema[] = [
  {
    id: 'youtube', quando: /\byou ?tube\b/i, togli: /\b(you ?tube|video|canal[ei]|ultim[oi]|recent[ei]|su)\b/gi,
    fonti: [{
      id: 'youtube', chiave: 'YOUTUBE_KEY', intestazione: 'x-goog-api-key',
      url: (q, t) => `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&q=${e(q)}&relevanceLanguage=it&regionCode=IT&maxResults=5${/ultim|recent|nuov/i.test(t) ? '&order=date' : ''}`,
      leggi: (c) => righe(c?.items).map((d) => voce(d.snippet?.title, `https://www.youtube.com/watch?v=${d.id?.videoId}`, d.snippet?.channelTitle, uno(d.snippet?.publishedAt).slice(0, 10), d.snippet?.description)),
    }],
  },
  {
    id: 'audiolibri', quando: /\baudio ?libr[oi]\b/i, togli: /\baudio ?libr[oi]\b/gi, domini: ['librivox.org', 'liberliber.it', 'raiplaysound.it', 'archive.org'],
    fonti: [archivio('archive-audio', 'collection:librivoxaudio')],
  },
  {
    id: 'podcast', quando: /\b(podcast|giornal[ei] radio|radiogiornal[ei])\b/i, togli: /\b(podcast|puntat[ae]|episodi[o]?|ultim[aeio])\b/gi,
    fonti: [{
      id: 'podcast', url: (q, t) => `https://itunes.apple.com/search?term=${e(q)}&country=IT&media=podcast&entity=${/puntat|episodi|ultim|giornal/i.test(t) ? 'podcastEpisode' : 'podcast'}&limit=5`,
      leggi: (c) => righe(c?.results).map((d) => voce(d.trackName, d.trackViewUrl, d.collectionName === d.trackName ? '' : d.collectionName, d.artistName, uno(d.releaseDate).slice(0, 10), pulisci(d.shortDescription || d.description, 300))),
    }],
  },
  {
    id: 'radio', quando: /\b(web ?radio|stazion[ei] radio|radio (italian[ae]|local[ei]|in diretta|online|che)|ascoltare (la )?radio|flusso radio)\b/i, togli: /\b(web ?radio|radio|stazion[ei]|dirett[ae]|online|flusso|ascoltare|italian[ae]|local[ei])\b/gi,
    fonti: [{
      id: 'radio', url: (q) => `https://all.api.radio-browser.info/json/stations/search?countrycode=IT&name=${e(q)}&hidebroken=true&order=votes&reverse=true&limit=5`,
      leggi: (c) => righe(c).map((d) => voce(d.name, d.homepage || d.url_resolved, d.tags, `ascolto diretto: ${uno(d.url_resolved)}`)),
    }],
  },
  {
    id: 'modelli-3d', quando: /\b(modell[oi]|file|oggett[oi]) (in )?(3d|stl|obj|step)\b|\b(stl|sketchfab|thingiverse|printables|makerworld)\b/i, togli: /\b(modell[oi]|file|oggett[oi]|3d|stl|obj|step|sketchfab|thingiverse|printables|makerworld|stampa(re)?|scaricabil[ei]|gratis|gratuit[oi])\b/gi,
    domini: ['printables.com', 'thingiverse.com', 'makerworld.com', 'sketchfab.com', 'grabcad.com', '3d.si.edu', 'cults3d.com'],
    fonti: [{
      id: 'sketchfab', url: (q) => `https://api.sketchfab.com/v3/search?type=models&q=${e(q)}&count=5`,
      leggi: (c) => righe(c?.results).map((d) => voce(d.name, d.viewerUrl, d.user?.displayName, d.isDownloadable ? 'scaricabile' : 'solo visione', d.license?.label, pulisci(d.description, 150))),
    }],
  },
  {
    id: 'leggi', quando: /\b(normattiva|gazzetta ufficiale|eur-?lex|decreto (legge|legislativo|ministeriale)|d\. ?lgs|d\. ?p\. ?r|d\. ?m\. ?\d|legge (n\.?|\d|regionale)|testo unico|regolamento (ue|europeo|edilizio)|direttiva (ue|europea))/i, togli: /$^/g,
    domini: ['normattiva.it', 'gazzettaufficiale.it', 'eur-lex.europa.eu', 'demetra.regione.emilia-romagna.it', 'cortecostituzionale.it', 'bosettiegatti.eu'], fonti: [],
  },
  {
    id: 'archivi', quando: /\b(archivi[o]? (di stato|storic[oi]|comunal[ei]|provincial[ei]|regional[ei]|notaril[ei]|parrocchial[ei]|fotografic[oi]|luce|digital[ei])|document[oi] (storic[oi]|d'archivio|d’archivio)|fond[oi] archivistic[oi]|mapp[ae] storic(a|he)|cartografia storica|catasto (storico|gregoriano|pontificio)|foto(grafie)? (storiche|d'epoca|d’epoca))\b/i, togli: /$^/g,
    domini: ['san.beniculturali.it', 'archiviodistatobologna.it', 'antenati.cultura.gov.it', 'archivi.beniculturali.it', 'internetculturale.it', 'europeana.eu', 'archivesportaleurope.net', 'patrimonio.archivioluce.com', 'storiaememoriadibologna.it', 'bibliotecasalaborsa.it', 'lombardiabeniculturali.it', 'gallica.bnf.fr', 'archive.org'],
    fonti: [],
  },
  {
    id: 'dati-aperti', quando: /\b(dat[oi] apert[oi]|open ?data|dataset|banc(a|he) dati)\b/i, togli: /\b(dat[oi]|apert[oi]|open ?data|dataset|banc(a|he)|comune|regione|sul(la|le)?)\b/gi, domini: ['dati.gov.it', 'istat.it', 'data.europa.eu', 'opendata.comune.bologna.it', 'dati.emilia-romagna.it'],
    fonti: [
      { id: 'dati-bologna', se: /\bbologna\b/i, url: (q) => `https://opendata.comune.bologna.it/api/explore/v2.1/catalog/datasets?where=${e(`"${q.replace(/\bbologna\b/gi, '').trim() || 'bologna'}"`)}&limit=4`, leggi: (c) => righe(c?.results).map((d) => voce(d.metas?.default?.title, `https://opendata.comune.bologna.it/explore/dataset/${d.dataset_id}/`, pulisci(d.metas?.default?.description, 300))) },
      ckan('dati-emilia-romagna', 'https://dati.emilia-romagna.it', (d) => `https://dati.emilia-romagna.it/dataset/${d.name}`, /emilia|romagna/i),
      ckan('dati-milano', 'https://dati.comune.milano.it', (d) => `https://dati.comune.milano.it/dataset/${d.name}`, /\bmilano\b/i),
      ckan('dati-italia', 'https://www.dati.gov.it/opendata', (d) => `https://www.dati.gov.it/view-dataset/dataset?id=${d.id}`),
    ],
  },
  {
    id: 'studi', quando: /\b(studi[o]? scientific[oi]|articol[oi] scientific[oi]|pubblicazion[ei] scientific(a|he)|paper|letteratura scientifica|tes[ei] di (laurea|dottorato)|arxiv|pubmed)\b/i, togli: /\b(studi[o]?|scientific(o|i|a|he)|articol[oi]|pubblicazion[ei]|paper|letteratura|arxiv|pubmed|recent[ei])\b/gi,
    domini: ['doaj.org', 'europepmc.org', 'arxiv.org', 'zenodo.org', 'core.ac.uk', 'amslaurea.unibo.it', 'hal.science', 'iris.unibo.it'],
    fonti: [
      { id: 'europepmc', se: /\b(fung\w+|amanit\w+|medic\w+|malatt\w+|farmac\w+|tossic\w+|biolog\w+|salute|virus|tumor\w+|pubmed)\b/i, url: (q) => `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${e(q)}&format=json&pageSize=4&resultType=core`, leggi: (c) => righe(c?.resultList?.result).map((d) => voce(d.title, `https://europepmc.org/article/${d.source}/${d.id}`, d.authorString, d.pubYear, pulisci(d.abstractText, 500))) },
      { id: 'doaj', url: (q) => `https://doaj.org/api/search/articles/${e(q)}?pageSize=4`, leggi: (c) => righe(c?.results).map((d) => voce(d.bibjson?.title, righe(d.bibjson?.link)[0]?.url ?? `https://doaj.org/article/${d.id}`, righe(d.bibjson?.author).map((a) => a?.name).slice(0, 3), d.bibjson?.year, pulisci(d.bibjson?.abstract, 500))) },
      { id: 'zenodo', url: (q) => `https://zenodo.org/api/records?q=${e(q)}&size=3`, leggi: (c) => righe(c?.hits?.hits).map((d) => voce(d.metadata?.title, d.links?.self_html, d.metadata?.publication_date, pulisci(d.metadata?.description, 400))) },
    ],
  },
  {
    id: 'arte', quando: /\b(oper[ae] d['’]arte|collezion[ei] (d['’]arte|dei muse[io]|di design)|quadr[oi] di|dipint[oi]|scultur[ae]|muse[oi] (online|digital[ei])|oggett[oi] di design|storia del design)\b/i, togli: /\b(oper[ae]|d['’]arte|arte|collezion[ei]|quadr[oi]|dipint[oi]|scultur[ae]|muse[oi]|online|digital[ei]|oggett[oi]|design|storia)\b/gi,
    domini: ['artic.edu', 'collections.vam.ac.uk', 'clevelandart.org', 'metmuseum.org', 'rijksmuseum.nl', 'moma.org', 'europeana.eu', 'catalogo.beniculturali.it', 'fondazionezeri.unibo.it', 'triennale.org', 'cooperhewitt.org', 'artsandculture.google.com'],
    fonti: [
      { id: 'vam', url: (q) => `https://api.vam.ac.uk/v2/objects/search?q=${e(q)}&page_size=3`, leggi: (c) => righe(c?.records).map((d) => voce(d._primaryTitle || d.objectType, `https://collections.vam.ac.uk/item/${d.systemNumber}/`, d.objectType, d._primaryMaker?.name, d._primaryDate, 'Victoria and Albert Museum')) },
      { id: 'chicago', url: (q) => `https://api.artic.edu/api/v1/artworks/search?q=${e(q)}&limit=3&fields=id,title,artist_display,date_display,medium_display`, leggi: (c) => righe(c?.data).map((d) => voce(d.title, `https://www.artic.edu/artworks/${d.id}`, d.artist_display, d.date_display, d.medium_display, 'Art Institute of Chicago')) },
    ],
  },
  {
    id: 'libri', quando: /\b(libr[oi]|romanz[oi]|ebook|e-book|bibliotec(a|he) digital[ei]|pdf (di|del|gratuit|liber)|manual[ei] (storic[oi]|scaricabil[ei]))\b/i, togli: /\b(libr[oi]|romanz[oi]|e-?book|bibliotec(a|he)|digital[ei]|pdf|scaricar[ei]|scaricabil[ei]|gratis|gratuit[oi]|legger[ei]|liber[oi])\b/gi,
    domini: ['liberliber.it', 'gutenberg.org', 'archive.org', 'openlibrary.org', 'opac.sbn.it', 'internetculturale.it', 'gallica.bnf.fr', 'doabooks.org', 'oapen.org', 'hathitrust.org', 'wikisource.org'],
    fonti: [
      { id: 'openlibrary', url: (q) => `https://openlibrary.org/search.json?q=${e(q)}&limit=4&fields=title,author_name,key,first_publish_year,ebook_access`, leggi: (c) => righe(c?.docs).map((d) => voce(d.title, `https://openlibrary.org${d.key}`, d.author_name, d.first_publish_year, ({ public: 'si legge gratis', borrowable: 'in prestito digitale' } as Record<string, string>)[d.ebook_access] ?? 'solo scheda')) },
      archivio('archive-testi', 'mediatype:texts'),
    ],
  },
  {
    id: 'reti-aperte', quando: /\b(bluesky|mastodon)\b/i, togli: /\b(bluesky|mastodon|post|pubblicat[oi]|scritt[oi]|dicono|parla(no)?)\b/gi,
    fonti: [
      { id: 'bluesky', se: /bluesky/i, url: (q) => `https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${e(q)}&lang=it&limit=5`, leggi: (c) => righe(c?.posts).map((d) => voce(`${d.author?.displayName || d.author?.handle} su Bluesky`, `https://bsky.app/profile/${d.author?.handle}/post/${uno(d.uri).split('/').at(-1)}`, uno(d.record?.createdAt).slice(0, 10), d.record?.text)) },
      { id: 'mastodon', se: /mastodon/i, url: (q) => `https://mastodon.social/api/v1/timelines/tag/${e(q.replace(/[^\p{L}\p{N}]/gu, ''))}?limit=5`, leggi: (c) => righe(c).map((d) => voce(`${d.account?.display_name || d.account?.acct} su Mastodon`, d.url, uno(d.created_at).slice(0, 10), d.content)) },
    ],
  },
  {
    id: 'forum', quando: /\b(forum|hacker ?news|stack ?(overflow|exchange)|discussioni online|cosa ne pensa la gente)\b/i, togli: /\b(forum|hacker ?news|stack ?(overflow|exchange)|discussioni|online|pensa|gente|dicono)\b/gi,
    fonti: [
      { id: 'feddit', url: (q) => `https://feddit.it/api/v3/search?q=${e(q)}&type_=Posts&sort=TopAll&limit=4`, leggi: (c) => righe(c?.posts).map((d) => voce(d.post?.name, d.post?.ap_id, uno(d.post?.published).slice(0, 10), pulisci(d.post?.body, 400))) },
      { id: 'hackernews', url: (q) => `https://hn.algolia.com/api/v1/search?query=${e(q)}&tags=story&hitsPerPage=4`, leggi: (c) => righe(c?.hits).map((d) => voce(d.title, `https://news.ycombinator.com/item?id=${d.objectID}`, uno(d.created_at).slice(0, 10), d.points && `${d.points} punti`, pulisci(d.story_text, 300))) },
    ],
  },
  {
    id: 'immagini', quando: /\b(immagin[ei]|foto(grafi[ea])?|icon[ae]) (liber[ae]|gratuit[ae]|senza (copyright|diritti)|di pubblico dominio|creative commons)\b/i, togli: /\b(immagin[ei]|foto(grafi[ea])?|icon[ae]|liber[ae]|gratuit[ae]|senza|copyright|diritti|pubblico|dominio|creative|commons)\b/gi,
    fonti: [{ id: 'openverse', url: (q) => `https://api.openverse.org/v1/images/?q=${e(q)}&page_size=5`, leggi: (c) => righe(c?.results).map((d) => voce(d.title, d.foreign_landing_url, d.creator, `licenza ${uno(d.license)} ${uno(d.license_version)}`)) }],
  },
  {
    id: 'enciclopedia', quando: /\b(wikipedia|enciclopedia)\b/i, togli: /\b(wikipedia|enciclopedia)\b/gi,
    fonti: [{ id: 'wikipedia', url: (q) => `https://it.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${e(q)}&gsrlimit=3&prop=extracts%7Cinfo&exintro=1&explaintext=1&inprop=url&format=json`, leggi: (c) => (Object.values(c?.query?.pages ?? {}) as any[]).sort((a, b) => a.index - b.index).map((d) => voce(d.title, d.fullurl, pulisci(d.extract, 900))) }],
  },
];

/** «Hai accesso a YouTube?» chiede dell'app: risponde la guida. */
const CAPACITA = /\b(perch[eé] non (riesci|puoi)|riesci a|hai accesso|accedi|sei in grado)\b/i;
const DA_FARE = /\b(scrivi(mi)?|riscrivi|correggi|traduci|riassumi|crea(mi)?|prepara(mi)?|disegna|progetta|racconta(mi)?|inventa)\b/i;
export function temaDi(testo: string): Tema | null {
  if (testo.length > 400 || DA_FARE.test(testo) || CAPACITA.test(testo) || /\b(non cercare|senza cercare)\b/i.test(testo)) return null;
  return TEMI.find((t) => t.quando.test(testo)) ?? null;
}

const VUOTE = new Set('a ad al allo alla ai agli alle di del dello della dei degli delle da dal dallo dalla dai dagli dalle in nel nello nella nei negli nelle su sul sullo sulla sui sugli sulle con per tra fra il lo la i gli le un uno una e ed o che chi cosa cos quale quali quanto quanti quanta quante quando dove come c è ci sono si mi me ti te ne non più anche puoi potresti vorrei voglio cerca cercami cercare trova trovami trovare dimmi fammi vedere mostrami consigliami consigli dammi esiste esistono hai ho sai qualche alcuni alcune miglior migliore migliori bello belli bella parla parlano parlami riguardo circa tutti tutte tutto l d dell all nell sull dall un’ link'.split(' '));
/** Dalla domanda alle parole da cercare: le banche dati vogliono parole, non frasi. */
export function paroleTema(testo: string, tema: Tema): string {
  return testo.replace(/\S+@\S+|https?:\/\/\S+|\+?\d[\d ./-]{6,}\d/g, ' ').replace(tema.togli, ' ').replace(/['’]/g, ' ').replace(/[^\p{L}\p{N} -]/gu, ' ')
    .split(/\s+/).filter((p) => p.length > 1 && !VUOTE.has(p.toLowerCase())).slice(0, 7).join(' ');
}

/** Il web di una volta: serve un sito e un'idea di passato. */
export function passatoDi(testo: string): { sito: string; anno: string | null } | null {
  if (testo.length > 400 || !/\b(wayback|web ?archive|archive\.org|com['’]?\s?era(no)?|era(no)? (una volta|allora)|passato|vecchi[oa]|version[ei] (precedent|vecchi|del|di)|anni fa|(nel|del|dal|nell['’]anno) (19|20)\d\d)\b/i.test(testo)) return null;
  for (const [, sito] of testo.matchAll(/(?:https?:\/\/)?(?:www\.)?((?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"'’),;?!]*)?)/gi)) {
    const host = sito.split('/')[0].toLowerCase();
    if (/(^|\.)archive\.org$/.test(host) || /\.(local|internal|lan|home|test|localhost|pdf|jpe?g|png|docx?|xlsx?|stl|js|ts|php|html?)$/.test(host)) continue;
    return { sito: sito.replace(/\.$/, ''), anno: /\b(199[4-9]|20[0-4]\d)\b/.exec(testo)?.[1] ?? null };
  }
  return null;
}

const INTESTAZIONI = { 'user-agent': 'GianAI/1.0 (+https://gian-ai.expo.app)', accept: 'application/json, */*' };
async function prendi(chiama: typeof fetch, id: string, url: string, ms: number, altre: Record<string, string> = {}): Promise<string> {
  try {
    const r = await intera(await chiama(url, { headers: { ...INTESTAZIONI, ...altre }, signal: AbortSignal.timeout(ms) }));
    if (r.ok) return (await r.text()).slice(0, 600_000);
    console.warn(`[canali] ${id}: HTTP ${r.status}`);
  } catch { console.warn(`[canali] ${id}: nessuna risposta`); }
  return '';
}
const json = (t: string) => { try { return JSON.parse(t); } catch { return null; } };

/** Interroga fino a `massimo` fonti insieme. `usate` = richieste esterne consumate. */
export async function interroga(tema: Tema, testo: string, chiama: typeof fetch, env: Record<string, string | undefined> = {}, massimo = 2, ms = 9_000): Promise<{ voci: Voce[]; usate: number }> {
  const q = paroleTema(testo, tema);
  if (!q) return { voci: [], usate: 0 };
  // Prima le fonti nominate o specifiche, poi quelle generali.
  const accese = tema.fonti.filter((f) => !f.chiave || env[f.chiave]);
  const adatte = [...accese.filter((f) => f.se?.test(testo)), ...accese.filter((f) => !f.se)].slice(0, massimo);
  const gruppi = await insieme(adatte.map(async (f) => {
    const c = json(await prendi(chiama, f.id, f.url(q, testo), ms, f.chiave ? { [f.intestazione!]: env[f.chiave]! } : {}));
    try { return f.leggi(c).filter((v): v is Voce => v !== null); } catch { return []; }
  }));
  // Una per volta da ogni fonte, così nessuna copre le altre.
  const voci: Voce[] = [];
  for (let i = 0; i < 5; i++) for (const g of gruppi) if (g[i] && !voci.some((v) => v.url === g[i].url)) voci.push(g[i]);
  return { voci: voci.slice(0, 7), usate: adatte.length };
}

/** Wayback Machine: prima l'elenco delle copie, una per anno, poi il testo della più vicina all'anno chiesto. */
export async function sfoglia({ sito, anno }: { sito: string; anno: string | null }, chiama: typeof fetch, ms = 12_000): Promise<{ voci: Voce[]; usate: number; muta?: string }> {
  const elenco = json(await prendi(chiama, 'wayback', `https://web.archive.org/cdx/search/cdx?url=${e(sito)}&output=json&fl=timestamp,original&filter=statuscode:200&filter=mimetype:text/html&collapse=timestamp:4&limit=40`, ms));
  const copie = righe(elenco).slice(1).filter((c) => /^\d{14}$/.test(c?.[0]) && /^https?:\/\/[^\s"<>]+$/.test(c?.[1])) as [string, string][];
  if (!copie.length) return { voci: [], usate: 1 };
  const indirizzo = ([t, u]: [string, string], modo = '') => `https://web.archive.org/web/${t}${modo}/${u}`;
  const scelta = anno ? copie.reduce((a, b) => (Math.abs(+b[0].slice(0, 4) - +anno) < Math.abs(+a[0].slice(0, 4) - +anno) ? b : a)) : copie[0];
  const testo = pulisci(await prendi(chiama, 'wayback-copia', indirizzo(scelta, 'id_'), ms), 4_000);
  const data = (t: string) => `${t.slice(6, 8)}/${t.slice(4, 6)}/${t.slice(0, 4)}`;
  /** La Wayback Machine limita spesso la lettura (429): in quel caso si danno i collegamenti, senza far immaginare il contenuto a un'AI. */
  const muta = testo ? undefined : `Ho trovato ${copie.length === 1 ? 'una copia' : `copie di ${copie.length} anni diversi`} di ${sito}, ma ora non riesco a leggerne il testo. Puoi aprirle da qui:`;
  return {
    muta, usate: 2,
    voci: [
      { titolo: `${sito}, copia del ${data(scelta[0])}`, url: indirizzo(scelta), testo },
      { titolo: `Tutte le copie di ${sito}`, url: `https://web.archive.org/web/*/${sito}`, testo: `Copie disponibili, la prima di ogni anno: ${copie.map((c) => data(c[0])).join(', ')}` },
    ],
  };
}

/** Qui conta ogni voce, non solo il sito: titolo e collegamento diretto, scritti dalla struttura. */
export const conVoci = (testo: string, voci: Voce[]) => `${testo.trim()}\n\n${voci.slice(0, 6).map((v) => `- [${v.titolo.replace(/[[\]]/g, '')}](${v.url.replace(/\(/g, '%28').replace(/\)/g, '%29')})`).join('\n')}`;
