// @vitest-environment node
/** API40H-1…5 (ottava revisione di ChatGPT) e le rotte che non avevano un turno. API40H-6 è in `eliminazione.test.ts` e nel percorso con il browser. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Mondo, orologi, osservaUscite } from './aiuti/mondo-api';
import { PERMESSI } from '@/lib/consenso';
import { GET as ELENCO, POST as ABILITA } from '@/app/api/abilita+api';
import { DELETE as ELIMINA } from '@/app/api/account+api';
import { POST as CANTIERE } from '@/app/api/cantiere+api';
import { POST as CHAT } from '@/app/api/chat+api';
import { DELETE as ANNULLA, POST as CREA } from '@/app/api/chiavi+api';
import { POST as DIAGNOSI } from '@/app/api/diagnosi+api';
import { GET as REPO, POST as GITHUB } from '@/app/api/github+api';
import { POST as GIUDICA } from '@/app/api/giudica+api';
import { POST as IMMAGINE } from '@/app/api/immagine+api';
import { DELETE as DISINVITA, GET as INVITI, POST as INVITA } from '@/app/api/inviti+api';
import { POST as MODIFICA } from '@/app/api/modifica+api';
import { POST as SCULTURA } from '@/app/api/scultura+api';
import { POST as TRASCRIVI } from '@/app/api/trascrivi+api';
import { POST as CHIEDI } from '@/app/api/v1/chat/completions+api';
import { GET as MODELLI } from '@/app/api/v1/models+api';
import { contrassegna } from '@/server/apprendimento';
import { azzeraControlli } from '@/server/costi';
import { MODELLI as MODELLI_AI } from '@/server/modelli';
import { chiudiTappa, improntaDi } from '@/server/tappa';
import { azzeraFreno, improntaChiave, nuovaChiave } from '@/server/esterna';
import { azzeraFerme } from '@/server/turno';

const V = new Date().toISOString().slice(0, 10), ID = '11111111-1111-4111-8111-111111111111', U = 'http://app/', BUONA = 'Ti consiglio di scrivere poche righe cortesi, con un ringraziamento sincero e un saluto.', D = 'Scrivimi una frase gentile per un collega', WEB = 'Cerca sul web gli orari del museo di Bologna';
const b64 = (t: string) => Buffer.from(t).toString('base64');
let m: Mondo, chiave: string, uscite: string[], ordine: string[], tieni: (n: string) => Promise<void> | void, casa: string, scultura: string, motore: object;
/** Ogni invio verso l'esterno, con il suo nome: AI, GitHub, motore 3D. Il database e Auth no. */
const invii = () => ordine.filter((x) => x.startsWith('→'));
beforeEach(async () => {
  azzeraFreno(); azzeraControlli(); azzeraFerme(); chiave = nuovaChiave(); m = new Mondo(await improntaChiave(chiave)); m.k.id = ID; uscite = []; ordine = []; tieni = () => {}; casa = 'RUNNING'; scultura = 'nuovo'; motore = { stato: 'lavoro', secondi: 1 };
  vi.restoreAllMocks(); orologi(() => m); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'info').mockImplementation(() => {});
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', GROQ_API_KEY: 'g', CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), OPENROUTER_APIKEY: '', TAVILY_KEY: 't', PROPRIETARIO_EMAIL: 'io@x.it', DESTINATARI_RISERVATI: '', GITHUB_CONNETTORE: 'acceso', GITHUB_TOKEN_REPO: 'gh', GITHUB_REPO_AMMESSI: 'tutte', GITHUB_TOKEN_ABILITA: 'ab', MOTORE_3D: 'acceso', HF_TOKEN_3D: 'hf', HF_SPAZIO_3D: 'io/officina',
    FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare', 'cloudflare:data', 'openrouter', 'tavily'].map((x) => `${x}:${V}`).join(',') })) vi.stubEnv(k, v);
  vi.unstubAllGlobals(); osservaUscite((t) => uscite.push(t));
  vi.stubGlobal('fetch', async (u: string, i: RequestInit = {}) => {
    const metodo = i.method ?? 'GET';
    if (u.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email: 'io@x.it', email_confirmed_at: 'x' });
    if (u.includes('/admin/users/')) { ordine.push('AUTH'); m.db.cascata('00000000-0000-4000-8000-0000000000aa'); return Response.json({}); }
    if (u.includes('/rest/v1/ricordi')) return Response.json([]);
    if (u.includes('/rest/v1/inviti')) { await tieni('inviti'); ordine.push(metodo === 'GET' ? 'leggi_inviti' : '→scrivi_invito'); return metodo === 'GET' ? Response.json([{ email: 'amica@x.it' }]) : new Response(null, { status: 201 }); }
    if (u.startsWith('http://db')) {
      const n = u.split('/').at(-1)!, a = JSON.parse(String(i.body)); await tieni(n); ordine.push(n); m.permessi = [...PERMESSI];
      if (n === 'leggi_consenso') return Response.json(m.db.permessi.get('00000000-0000-4000-8000-0000000000aa'));
      if (n === 'prenota_giudizio') return Response.json(a.p_candidati[0].id);
      if (n === 'prossima_abilita') return Response.json({ id: 'orto', vista: '', voci: 0, restano: 0 });
      if (n === 'prenota_scultura') return Response.json(/^(nuovo|riprova)$/.test(scultura) ? `${scultura}:${crypto.randomUUID()}` : scultura);
      if (n === 'riprendi_scultura') return Response.json(true);
      if (n === 'elenca_abilita') return Response.json([]);
      if (/^(salva_abilita|trattieni_abilita|segna_scultura|registra_esiti)$/.test(n)) return new Response(null, { status: 204 });
      return m.rpc(n, a);
    }
    const via = new URL(u), dove = `→${metodo} ${via.hostname.replace(/^api\./, '')}${via.pathname}`; await tieni(dove); ordine.push(dove);
    if (via.hostname === 'api.github.com') {
      if (/\/repos\/gianpaolobol\/[\w-]+$/.test(via.pathname)) return Response.json({ id: 7, full_name: 'gianpaolobol/prova', private: false, owner: { login: 'gianpaolobol' }, default_branch: 'main' });
      if (via.pathname === '/user/repos') return metodo === 'POST' ? Response.json({ full_name: 'io/nuova', html_url: 'https://github.com/io/nuova' }, { status: 201 }) : Response.json([{ id: 7, full_name: 'gianpaolobol/prova', owner: { login: 'gianpaolobol' }, pushed_at: '' }]);
      if (via.pathname.endsWith('/runs')) return Response.json({ workflow_runs: [] });
      if (via.pathname === '/graphql') return Response.json({ data: { repository: { databaseId: 7, isPrivate: false, description: null, owner: { login: 'gianpaolobol' }, defaultBranchRef: { target: { oid: 'c'.repeat(40) } } } } });
      if (via.pathname.endsWith('/dispatches')) return new Response(null, { status: 204 });
      if (metodo === 'POST' && via.pathname.endsWith('/pulls')) return Response.json({ number: 5, html_url: 'https://github.com/io/a/pull/5' }, { status: 201 });
      if (metodo !== 'GET') return Response.json({}, { status: 201 });
      if (via.pathname.includes('/git/ref/')) return Response.json({ object: { sha: 'abc' } });
      if (via.pathname.includes('/git/trees/')) return Response.json({ tree: ['README.md', 'a.txt', 'b.txt', 'c.txt', 'd.txt', 'e.txt'].map((path) => ({ path, type: 'blob', size: 10 })) });
      if (via.pathname.includes('/search/code')) return Response.json({ items: [{ path: 'a.txt' }] });
      if (via.pathname.endsWith('/contents/abilita')) return Response.json([{ type: 'file', name: 'orto.json', sha: 'a'.repeat(40) }]);
      if (via.pathname.endsWith('/abilita/orto.json')) return new Response(JSON.stringify({ nome: 'Orto', repo: 'gianpaolobol/orto', ramo: 'main', per: 'proprietario', quando: ['orto'], istruzioni: 'Usa le schede.', minimo: 1, fonti: ['uno', 'due', 'tre', 'quattro'].map((x) => ({ file: `${x}.md` })) }));
      if (via.pathname.endsWith('/commits/main')) return new Response('c'.repeat(40));
      if (via.pathname.endsWith('/commits')) return Response.json([{ sha: 'abc' }]); if (via.pathname.includes('/commits') || via.pathname.endsWith('/pulls')) return Response.json([]);
      if (/\/contents\/\w+\.md$/.test(via.pathname)) return new Response('# Salvia\nFiori viola');
      return Response.json({ sha: 'f1', encoding: 'base64', content: b64('uno\nperché\ntre\n') });
    }
    if (via.pathname === '/api/whoami-v2') return Response.json({ name: 'io', id: 'x', isPro: false, canPay: false });
    if (via.pathname.endsWith('/runtime')) return Response.json({ stage: casa, hardware: { current: 'zero-a10g', requested: 'zero-a10g' } });
    if (via.pathname === '/api/spaces/io/officina') return Response.json({ id: 'io/officina', private: true, host: 'https://io-officina.hf.space' });
    if (via.pathname.includes('/file=')) return new Response(new Uint8Array(500).fill(65));
    if (via.hostname.endsWith('hf.space')) return metodo === 'POST' ? Response.json({ event_id: 'evento-123456' }) : new Response(`event: complete\ndata: ${JSON.stringify([motore])}\n\n`);
    if (u.includes('/run/')) return Response.json({ result: { image: 'iVBORw0KGgo'.padEnd(1_200, 'A') }, success: true });
    if (u.includes('/audio/')) return Response.json({ text: 'Buongiorno a tutti quanti', duration: 40, segments: [] }, { headers: { 'x-ratelimit-limit-requests': '100' } });
    return Response.json({ choices: [{ message: { content: /voto/i.test(String(i.body)) && ordine.includes('prenota_giudizio') ? '{"voto": 8, "argomento": "scrittura"}' : BUONA }, finish_reason: 'stop' }] }, { headers: { 'x-ratelimit-limit-requests': '100' } });
  });
});
const h = { authorization: 'Bearer t' }, req = (corpo: object) => new Request(U, { method: 'POST', headers: h, body: JSON.stringify(corpo) });
const chiedi = (testo = D) => CHIEDI(new Request(U, { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: testo }] }), headers: { authorization: `Bearer ${chiave}`, 'x-real-ip': 'h' } }));
const elimina = async () => { const r = await ELIMINA(new Request(U, { method: 'DELETE', headers: h })); return [r.status, (await r.json()).codice ?? 'ok']; }, annulla = async () => (await ANNULLA(new Request(U, { method: 'DELETE', headers: h, body: JSON.stringify({ id: ID }) }))).json();
const VIE: Record<string, () => Promise<Response>> = {
  programma: () => chiedi(), chat: () => CHAT(req({ messaggi: [{ ruolo: 'user', testo: D }], memoria: false, web: false, riservata: false })), immagine: () => IMMAGINE(req({ descrizione: 'un gatto sul tetto', forma: 'quadrata', seme: 1 })),
  dettatura: () => TRASCRIVI(new Request('http://app/api/trascrivi', { method: 'POST', headers: { ...h, 'content-type': 'audio/webm' }, body: new Uint8Array(2_000) })),
};
const speso = () => m.db.rigaUso('00000000-0000-4000-8000-0000000000aa', m.db.oggi())?.secondi ?? 0;
/** Il database ha finito la transazione, poi la connessione cade mentre il corpo sta arrivando. */
const spezzata = (inizio = '') => new Response(new ReadableStream({ start(c) { if (inizio) c.enqueue(new TextEncoder().encode(inizio)); c.error(new TypeError('terminated')); } }, new ByteLengthQueuingStrategy({ highWaterMark: 1 })), { headers: { 'content-type': 'application/json' } });
/** Il passo è stato eseguito e la risposta non è quella prevista: errore, nessun turno aperto, nessun secondo, nessuna uscita. */
const intatto = async (via: () => Promise<Response>, come: string) => {
  const r = await via(); await r.text().catch(() => ''); m.dopo = () => null; expect(r.status, come).toBe(503); expect(uscite, come).toEqual([]); expect(speso(), come).toBe(0); expect(ordine.length + 1, come).toBeLessThanOrEqual(10); expect(m.db.stato('00000000-0000-4000-8000-0000000000aa', null), come).toBe('confermata');
};

describe('API40H-1: un corpo interrotto non è un null', () => {
  const PASSI: [string, string][] = [['programma', 'apri_chiave'], ['programma', 'prenota_modello_chiave'], ['programma', 'chiudi_api'], ['chat', 'inizia_chat'], ['immagine', 'prenota_uso'], ['dettatura', 'prenota_uso']];
  for (const [via, passo] of PASSI) for (const inizio of ['', 'nul', '{"esito":"ok"']) it(`${via}, ${passo}, arrivati «${inizio}»`, async () => { m.dopo = (n) => n === passo ? spezzata(inizio) : null; await intatto(VIE[via], passo); expect(await elimina()).toEqual([200, 'ok']); });
  it('un null detto dal database resta un no', async () => { m.dopo = (n) => n === 'apri_chiave' ? Response.json(null) : null; expect((await chiedi()).status).toBe(401); });
});

describe('API40H-2: ogni funzione ha la sua forma', () => {
  const SBAGLIATE: Record<string, { via: string[]; con: unknown[] }> = {
    inizia_chat: { via: ['chat'], con: ['ok', 'rinunciato', 'limite_giorno', ['ok'], [{ esito: 'ok' }], { esito: ['ok'] }, { esito: { esito: 'ok' } }, { esito: 'OK' }] },
    prenota_uso: { via: ['immagine', 'dettatura'], con: [{ esito: 'ok' }, { esito: 'limite_giorno' }, ['ok'], [['ok']], 'OK', true] },
  };
  for (const [passo, { via, con }] of Object.entries(SBAGLIATE)) for (const nome of via) for (const v of con) it(`${nome}: ${passo} dice ${JSON.stringify(v)}`, async () => { m.dopo = (n) => n === passo ? Response.json(v) : null; await intatto(VIE[nome], JSON.stringify(v)); });
});

describe('API40H-3: un sì senza persona o senza chiave non è un sì', () => {
  const tocca = (f: (v: any) => any) => { m.dopo = (n, v) => n === 'apri_chiave' && v?.esito === 'ok' ? Response.json(f(structuredClone(v))) : null; };
  const CASI: Record<string, (v: any) => any> = {
    'senza chiave': ({ chiave: _, ...v }) => v, 'chiave null': (v) => ({ ...v, chiave: null }), 'chiave vuota': (v) => ({ ...v, chiave: '' }), 'chiave numero': (v) => ({ ...v, chiave: 7 }), 'chiave non valida': (v) => ({ ...v, chiave: 'x' }), 'chiave in un elenco': (v) => ({ ...v, chiave: [v.chiave] }),
    'senza persona': ({ utente: _, ...v }) => v, 'persona vuota': (v) => ({ ...v, utente: '' }), 'persona oggetto': (v) => ({ ...v, utente: { id: '00000000-0000-4000-8000-0000000000aa' } }), 'sì e tetto insieme': (v) => ({ ...v, limite: true }), 'tetto strano': () => ({ limite: 'true' }), 'elenco': (v) => [v],
  };
  for (const [come, f] of Object.entries(CASI)) it(come, async () => { tocca(f); await intatto(VIE.programma, come); });
  for (const come of ['senza chiave', 'chiave null', 'chiave non valida']) it(`${come}, mentre l’annullamento è già arrivato a questo server: non parte e non esce nulla`, async () => {
    let libera!: () => void, qui!: () => void; const b = new Promise<void>((r) => { libera = r; }), arrivata = new Promise<void>((r) => { qui = r; }); tieni = (n) => { if (n === 'annulla_chiave') { qui(); return b; } };
    tocca(CASI[come]); const d = annulla(); await arrivata; const r = await chiedi(); await r.text(); expect(r.status).not.toBe(200); expect(invii()).toEqual([]); expect(uscite).toEqual([]); m.dopo = () => null; libera(); expect((await d).stato).toBe('confermata');
  });
});

describe('API40H-4: la prenotazione della ricerca accetta solo le risposte previste', () => {
  const STRANE: [string, () => Response][] = [['elenco', () => Response.json([])], ['elenco pieno', () => Response.json([{ id: 'web-tavily' }])], ['motore non chiesto', () => Response.json({ id: 'web-altro' })], ['id numero', () => Response.json({ id: 3 })], ['id e limite', () => Response.json({ id: 'web-tavily', limite: true })], ['id e annullata falsa', () => Response.json({ id: 'web-tavily', annullata: false })], ['limite falso', () => Response.json({ limite: false })], ['annullata a parole', () => Response.json({ annullata: 'true' })],
    ['risposta conservata', () => Response.json({ risposta: { testo: 'Testo di un’altra persona', web: true } })], ['risposta e id', () => Response.json({ id: 'web-tavily', risposta: { testo: 'x' } })], ['campo sconosciuto', () => Response.json({ altro: 1 })], ['stringa', () => Response.json('web-tavily')], ['numero', () => Response.json(1)], ['vero', () => Response.json(true)], ['null', () => Response.json(null)], ['vuoto', () => new Response('')], ['corpo interrotto', () => spezzata('{}')], ['testo rotto', () => new Response('<html>')]];
  for (const [come, f] of STRANE) it(come, async () => { m.dopo = (n) => n === 'prenota_ricerca_chiave' ? f() : null; await intatto(() => chiedi(WEB), come); expect(ordine).toContain('prenota_ricerca_chiave'); expect(invii(), 'nessun ripiego su un’altra AI').toEqual([]); });
  it('le quattro previste valgono come prima', async () => {
    for (const [v, stato] of [[{}, 200], [{ limite: true }, 200], [{ annullata: true }, 401]] as const) { azzeraFreno(); m.dopo = (n) => n === 'prenota_ricerca_chiave' ? Response.json(v) : null; const r = await chiedi(WEB); await r.text(); expect(r.status, JSON.stringify(v)).toBe(stato); }
    m.dopo = () => null; azzeraFreno(); ordine = []; const r = await chiedi(WEB); await r.text(); expect(r.status).toBe(200); expect(invii().length).toBeGreaterThan(0);
  });
});

describe('API40H-5: provare il collegamento', () => {
  const prova = () => MODELLI(new Request(U, { headers: { authorization: `Bearer ${chiave}`, 'x-real-ip': 'h' } }));
  it('solo un vero dice sì e solo un falso dice no: tutto il resto è 503', async () => {
    expect((await prova()).status).toBe(200); m.annulla(); expect((await prova()).status).toBe(401);
    for (const [come, f] of [['null', () => Response.json(null)], ['oggetto', () => Response.json({})], ['"false"', () => Response.json('false')], ['"true"', () => Response.json('true')], ['zero', () => Response.json(0)], ['uno', () => Response.json(1)], ['elenco', () => Response.json([])], ['vuoto', () => new Response('')], ['interrotto', () => spezzata('fal')], ['rotto', () => new Response('<html>')]] as const) { azzeraFreno(); m.dopo = (n) => n === 'chiave_esiste' ? f() : null; expect((await prova()).status, come).toBe(503); }
  });
});

describe('le altre risposte del database', () => {
  it('chiave creata, risposta che non si capisce: non si dice «riservato», si dice che non si sa', async () => { for (const v of [null, {}, 1, 'altro']) { m.dopo = (n) => n === 'crea_chiave' ? Response.json(v) : null; const r = await CREA(req({ nome: 'Prova due' })); expect(r.status, String(v)).toBe(503); } });
  it('chat: un modello mai chiesto non si usa', async () => { m.dopo = (n) => n === 'prenota_modello' ? Response.json({ id: 'x' }) : null; const r = await VIE.chat(); await r.text(); expect(r.status).toBe(503); expect(invii()).toEqual([]); });
});

/** Autenticata → ferma prima del primo passo → account eliminato → riprende. E, all'inverso, già cominciata → si prova a eliminare. */
describe('nessuna rotta spedisce, scrive o consegna dopo l’eliminazione', () => {
  const foto = JSON.parse(readFileSync('tests/dati/foto.json', 'utf8')).pulita as string, modifiche = ['a.txt', 'b.txt'].map((file) => ({ file, cerca: 'perché', sostituisci: 'però' }));
  const lavoro = (c: object) => SCULTURA(req({ codice: 'a'.repeat(32), ...c }));
  const R = 'gianpaolobol/prova', prima = async (f: (c: object) => Promise<Response>, c: object) => { const r = await (await f(c)).json(); expect(r.continua).toBeTruthy(); m.sfasato += 1; ordine = []; uscite = []; return { ...c, continua: r.continua }; };
  const leggi = (c: object) => GITHUB(req(c)), cambia = (c: object) => MODIFICA(req(c)), abilita = (c: object) => ABILITA(req(c)), DOMANDA = { repo: R, domanda: 'modifica il programma principale' }, FILE = { repo: R, domanda: 'come funziona il programma principale?' }, CAMBIO = { repo: R, titolo: 'Prova', modifiche, approvazione: 1 };
  /** Ogni voce prepara ciò che serve (la prima tappa, il contrassegno, il biglietto) e rende la richiesta da provare. */
  const ROTTE: Record<string, () => Promise<() => Promise<Response>>> = {
    'elenco repo': async () => () => REPO(new Request(U, { headers: h })), 'riassunto repo': async () => () => leggi({ repo: '*', domanda: 'x' }), 'lettura repo': async () => () => leggi(DOMANDA), 'lettura repo, storia': async () => () => leggi({ ...FILE, parte: 'storia' }), 'lettura repo, quattro file': async () => () => leggi(FILE),
    'modifica, controllo': async () => () => cambia(CAMBIO), 'modifica, scrittura': async () => { const c = await prima(cambia, CAMBIO); return () => cambia(c); }, 'nuova repo': async () => () => CANTIERE(req({ azione: 'crea', nome: 'nuova' })), pubblicazione: async () => () => CANTIERE(req({ azione: 'pubblica', repo: R })), 'stato pubblicazione': async () => () => CANTIERE(req({ azione: 'stato', segno: 'abcdef01' })),
    abilità: async () => () => abilita({}), 'abilità, file': async () => { const c = await prima(abilita, {}); return () => abilita(c); }, 'elenco abilità': async () => () => ELENCO(new Request(U, { headers: h })),
    giudizio: async () => { const giudizio = await contrassegna('s', { utente: '00000000-0000-4000-8000-0000000000aa', ia: 'Llama', argomento: 'scrittura', domanda: D, risposta: BUONA, chiuso: true, presso: 'groq' }); return () => GIUDICA(req({ domanda: D, risposta: BUONA, giudizio })); },
    'voto già dato': async () => { const giudizio = await contrassegna('s', { utente: '00000000-0000-4000-8000-0000000000aa', ia: 'Llama', argomento: 'scrittura', domanda: D, risposta: BUONA, chiuso: false, esiti: [{ argomento: 'scrittura', ia: 'Llama', voto: 1, peso: 1 }] }); return () => GIUDICA(req({ domanda: D, risposta: BUONA, giudizio })); },
    collaudo: async () => () => DIAGNOSI(req({ modello: MODELLI_AI.find((x) => x.fornitore === 'groq')!.id })), invito: async () => () => INVITA(req({ email: 'altra@x.it' })), 'elenco inviti': async () => () => INVITI(new Request(U, { headers: h })), 'invito tolto': async () => () => DISINVITA(new Request(U, { method: 'DELETE', headers: h, body: JSON.stringify({ email: 'altra@x.it' }) })),
    'modello 3D': async () => () => lavoro({ azione: 'avvia', foto, altezza_mm: 50, dettaglio: 'bozza', seme: 1 }), 'modello 3D, da riprendere': async () => { scultura = 'riprova'; motore = { stato: 'sconosciuto', secondi: 0 }; return () => lavoro({ azione: 'avvia', foto, altezza_mm: 50, dettaglio: 'bozza', seme: 1 }); }, 'modello 3D, già conosciuto': async () => { scultura = 'riprova'; return () => lavoro({ azione: 'avvia', foto, altezza_mm: 50, dettaglio: 'bozza', seme: 1 }); },
    'modello 3D, esito': async () => { const { biglietto } = await (await lavoro({ azione: 'avvia', foto, altezza_mm: 50, dettaglio: 'bozza', seme: 1 })).json(); ordine = []; uscite = []; return () => lavoro({ azione: 'esito', biglietto }); },
    'modello 3D, ritiro': async () => { const { biglietto } = await (await lavoro({ azione: 'avvia', foto, altezza_mm: 50, dettaglio: 'bozza', seme: 1 })).json(); motore = { path: `/tmp/officina-a1/${'a'.repeat(32)}.maglia` }; ordine = []; uscite = []; return () => lavoro({ azione: 'ritira', biglietto }); },
  };
  for (const [nome, prepara] of Object.entries(ROTTE)) {
    it(`${nome}: account eliminato fra l’accesso e il primo passo`, async () => {
      const via = await prepara(), f = globalThis.fetch; let fatto = false, prima = 0; vi.stubGlobal('fetch', async (u: string, i: RequestInit) => { const r = await f(u, i); if (u.endsWith('/auth/v1/user') && !fatto) { fatto = true; expect(await elimina()).toEqual([200, 'ok']); uscite = []; prima = ordine.length; } return r; });
      const r = await via(); await r.text(); expect(r.status).toBe(403); expect(ordine.slice(prima)).toEqual(['apri_lavoro']); expect(uscite).toEqual([]);
    });
    it(`${nome}: via libera all’eliminazione dato, account non ancora sparito: non comincia nulla`, async () => {
      const via = await prepara(); m.db.prepara_eliminazione({ p_utente: '00000000-0000-4000-8000-0000000000aa', p_tentativo: 'x' }); ordine = []; const r = await via(); await r.text(); expect(r.status).toBe(409); expect(ordine).toEqual(['apri_lavoro']); expect(uscite).toEqual([]);
    });
    it(`${nome}: a metà strada, e poi con la risposta pronta, l’eliminazione aspetta. Al massimo dieci richieste`, async () => {
      const via = await prepara(), visti: unknown[] = []; ordine = []; tieni = async (n) => { if (!/apri_lavoro|eliminazione/.test(n)) { const t = tieni; tieni = () => {}; visti.push(await elimina()); tieni = t; } };
      const r = await via(); tieni = () => {}; expect(r.status, r.status === 200 ? '' : await r.clone().text()).toBe(200); expect(visti.length).toBeGreaterThan(0); for (const v of visti) expect(v).toEqual([409, 'attesa']); expect(await elimina()).toEqual([409, 'attesa']); expect(ordine).not.toContain('AUTH'); expect(uscite).toEqual([]);
      await r.text(); expect(uscite).toHaveLength(1); expect(ordine.filter((x) => x !== 'prepara_eliminazione').length + 1).toBeLessThanOrEqual(10); expect(await elimina()).toEqual([200, 'ok']); expect(uscite).toHaveLength(1);
    });
    it(`${nome}: un passo fallisce, o l’apertura si perde: nessun turno resta aperto`, async () => {
      const via = await prepara(), f = globalThis.fetch; vi.stubGlobal('fetch', async (u: string, i: RequestInit) => { if (!u.startsWith('http://db')) throw new TypeError('rete'); return f(u, i); }); await (await via()).text(); expect(m.db.stato('00000000-0000-4000-8000-0000000000aa', null)).toBe('confermata');
      for (const strana of [() => spezzata('"o'), () => Response.json({ esito: 'ok' }), () => Response.json(null), () => new Response('')]) { ordine = []; uscite = []; m.dopo = (n) => n === 'apri_lavoro' ? strana() : null; expect((await via()).status).toBe(503); expect(ordine).toEqual(['apri_lavoro', 'fine_turno']); expect(uscite).toEqual([]); expect(m.db.stato('00000000-0000-4000-8000-0000000000aa', null)).toBe('confermata'); }
    });
  }
  it('la prima tappa non vale per un’altra persona, un’altra richiesta, dopo dieci minuti o ritoccata', async () => {
    const c: any = await prima(cambia, CAMBIO), no = async (x: object) => { ordine = []; const r = await cambia(x); expect(r.status).toBe(409); expect(ordine).toEqual([]); };
    await no({ ...c, repo: 'gianpaolobol/b' }); await no({ ...c, modifiche: [{ ...modifiche[0], sostituisci: 'altro' }] }); await no({ ...c, continua: c.continua.slice(0, -6) + 'AAAA==' }); await no({ ...c, continua: 7 }); await no({ ...c, continua: await chiudiTappa('s', 'altro', '00000000-0000-4000-8000-0000000000aa', {}) });
    const dati = { base: '/repos/x/y', principale: 'main', partenza: 'abc' }, scopo = `modifica|${await improntaDi([R, modifiche])}`; await no({ ...c, continua: await chiudiTappa('s', scopo, 'altra', dati) }); expect(c.continua).not.toContain('gianpaolobol'); expect(atob(c.continua)).not.toContain('gianpaolobol'); m.passa(601_000); await no(c);
  });
  // Cambiata con API40I-7: prima chiedeva che funzionassero lo stesso. Senza turno non si comincia nulla.
  for (const [nome, prepara] of Object.entries(ROTTE)) it(`${nome}: senza la migrazione 0011 resta ferma`, async () => { const via = await prepara(); ordine = []; m.prima = (n) => /apri_lavoro|fine_turno/.test(n) ? Response.json({}, { status: 404 }) : null; const r = await via(); expect(r.status).toBe(503); await r.text(); expect(uscite).toEqual([]); expect(invii()).toEqual([]); });
});
