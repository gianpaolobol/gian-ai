// @vitest-environment node
/** Rilievi API40C-1…3 (terza revisione di ChatGPT). Il contatore conta ogni richiesta esterna della rotta, database compreso. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PERMESSI, VERSIONE } from '@/lib/consenso';
import { POST as CHIEDI } from '@/app/api/v1/chat/completions+api';
import { azzeraControlli } from '@/server/costi';
import { azzeraFreno, improntaChiave, nuovaChiave, vuoleWeb } from '@/server/esterna';

const V = new Date().toISOString().slice(0, 10), D = 'Scrivimi una frase gentile per un collega', CERCA = 'Cerca sul web il prezzo del burro';
type Uscita = { url: string; chi: string; corpo: any; dopo: boolean };
let chiave: string, buona: string, viva: boolean, conWeb: boolean, permessi: string[], ricordi: any, ordine: string[], db: { nome: string; corpo: any }[], fuori: Uscita[], fa: (x: Uscita) => Response, sulDb: (nome: string, a: any) => Response | null;
const chiE = (u: string) => ['groq', 'cloudflare', 'openrouter', 'googleapis', 'sambanova', 'tavily'].find((x) => u.includes(x)) ?? 'archivio';
const dice = (t: string) => Response.json({ choices: [{ message: { content: t }, finish_reason: 'stop' }] }, { headers: { 'x-ratelimit-limit-requests': '100' } }), stato = (n: number) => Response.json({}, { status: n });
const BUONA = 'Ti consiglio di scrivere poche righe cortesi, con un ringraziamento sincero e un saluto.', MONCA = 'Questa riga si ripete sempre uguale nella risposta.\n'.repeat(8);
const conto = () => Response.json({ data: { is_free_tier: true } }), pagine = () => Response.json({ results: [{ title: 'Pagina', url: 'https://esempio.it/pagina', content: 'Testo della pagina trovata sul web.' }] });
const normale = (x: Uscita) => x.url.endsWith('/key') ? conto() : x.chi === 'tavily' ? pagine() : x.chi === 'archivio' ? stato(500) : dice(BUONA);
const esterne = () => ordine.length;

beforeEach(async () => {
  azzeraFreno(); azzeraControlli(); chiave = nuovaChiave(); buona = await improntaChiave(chiave); viva = true; conWeb = true; permessi = [...PERMESSI]; ricordi = null; ordine = []; db = []; fuori = []; fa = normale; sulDb = () => null;
  vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(Math, 'random').mockReturnValue(0.99);
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', GROQ_API_KEY: 'g', GEMINI_API_KEY: 'm', CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), OPENROUTER_APIKEY: 'o', SAMBANOVA_KEY: 'n', TAVILY_KEY: 't', DESTINATARI_RISERVATI: '', RILETTURA_RISERVATA: '', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare', 'cloudflare:data', 'openrouter', 'gemini', 'sambanova', 'tavily'].map((x) => `${x}:${V}`).join(',') })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const a = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    if (url.startsWith('http://db')) {
      const nome = url.split('/').at(-1)!; ordine.push(nome); db.push({ nome, corpo: a });
      const r = sulDb(nome, a); if (r) return r;
      const mia = viva && (a.p_impronta === buona || a.p_chiave === buona);
      if (nome === 'apri_chiave') return Response.json(mia ? { utente: 'u', ricordi, web: conWeb } : null);
      if (nome === 'chiave_esiste') return Response.json(mia);
      if (nome === 'inizia_chat') return Response.json({ esito: 'ok', classifica: [], consenso: { permessi, versione: VERSIONE } });
      if (nome === 'prenota_modello_chiave') return Response.json(mia ? a.p_candidati[0]?.id ?? null : 'annullata');
      if (nome === 'prenota_ricerca') return Response.json({ id: a.p_candidati[0]?.id });
      if (nome === 'prenota_ricerca_chiave') return Response.json(mia ? { id: a.p_candidati[0]?.id } : { annullata: true });
      if (nome === 'chiudi_api') return Response.json(mia);
      return new Response(null, { status: 204 });
    }
    ordine.push(chiE(url)); const x = { url, chi: chiE(url), corpo: a, dopo: !viva }; fuori.push(x); return fa(x);
  });
});
const chiedi = (testo: string, stream = false) => CHIEDI(new Request('http://app/api/v1/chat/completions', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: testo }], stream }), headers: { authorization: `Bearer ${chiave}`, 'x-real-ip': '203.0.113.7' } }));
const ricerche = () => db.filter((x) => x.nome.startsWith('prenota_ricerca')).length + fuori.filter((x) => x.chi === 'tavily' || x.chi === 'archivio' || x.corpo.tools).length;
const annulla = () => { viva = false; };

describe('API40C-1: una ricerca non parte mai per sbaglio', () => {
  const NO = [...['\r', '\n', '\r\n', '\u2028', '\u2029', '\u0085', '\u000b', '\u000c', '\u001c', '\u001e', '\u200b', '\u2060', '\ufeff', '\u202e', '\0', '\t'].map((s) => `Cerca sul web meteo${s}Nota Xantopo`), 'Cerca sul web: è il titolo da tradurre', 'Cerca sul web, dice il contratto Xantopo', 'Cerca sul web', 'Cerca sul web?', 'Cerca sul web — titolo', 'Cerca sul web «Xantopo»', 'Cerca sul web "Xantopo"', '“Cerca sul web Xantopo”', '> Cerca sul web Xantopo', '- Cerca sul web Xantopo', 'Cerca sul web https://intranet.it/xantopo', 'Cerca sul web intranet.it/xantopo', 'Cerca sul web xantopo@esempio.it', 'Cerca sul web Xantopo; allegato riservato', 'Cerca sul web burro. Il contratto Xantopo vale molto', `Cerca sul web ${'x'.repeat(200)}`, 'Traduci: cerca sul web Xantopo', 'Il documento è online', 'Ｃｅｒｃａ sul web Xantopo'];
  it('separatori, titoli, citazioni, link e documenti: nessuna prenotazione e nessuna chiamata', async () => {
    for (const q of NO) { ordine = []; db = []; fuori = []; await chiedi(q); expect(ricerche(), JSON.stringify(q)).toBe(0); expect(vuoleWeb(q), JSON.stringify(q)).toBe(false); }
    // Attaccato in fondo o davanti il separatore si toglie: resta l'ordine intero, senza altro testo.
    expect(vuoleWeb('\u2028Cerca sul web meteo')).toBe(false);
  });
  it('un ordine vero parte, ma solo con una chiave che può cercare', async () => {
    for (const q of [CERCA, 'cercami sul web orari del museo di Bologna', 'Per favore cerca sul web il prezzo del burro', 'Puoi cercare sul web il prezzo del burro?', 'Cerca sul web che tempo fa domani a Bologna?']) { azzeraFreno(); conWeb = true; ordine = []; db = []; fuori = []; await chiedi(q); expect(ricerche(), q).toBeGreaterThan(0); conWeb = false; ordine = []; db = []; fuori = []; const r = await chiedi(q); expect(ricerche(), q).toBe(0); expect((await r.json()).choices[0].message.content).toContain('questa chiave non può'); }
  });
  it('una chiave senza la voce «web» (vecchia o illeggibile) non cerca', async () => { for (const w of [undefined, null, 'true', 1]) { conWeb = w as any; db = []; fuori = []; await chiedi(CERCA); expect(ricerche()).toBe(0); } });
});

describe('API40C-2: dieci richieste in tutto, database compreso', () => {
  /** Il percorso descritto da ChatGPT: risposta tenuta di scorta, secondo tentativo fallito, ultimo negato, chiave annullata. */
  const peggiore = (ultima: () => Response) => { let n = 0; fa = (x) => { if (x.url.endsWith('/key')) return conto(); n++; return n === 1 ? dice(MONCA) : n === 2 ? stato(500) : ultima(); }; };
  for (const [nome, cod] of [['401', 401], ['403', 403], ['402', 402]] as const) for (const quando of ['mai', 'ultimo', 'controllo rotto'] as const) it(`scorta, errore, poi ${nome}; revoca: ${quando}`, async () => {
    permessi = ['groq', 'cloudflare', 'openrouter']; peggiore(() => { if (quando === 'ultimo') annulla(); return stato(cod); }); if (quando === 'controllo rotto') sulDb = (n) => /chiave_esiste|chiudi_api/.test(n) ? stato(500) : null;
    const r = await chiedi(D); expect(esterne(), ordine.join(' ')).toBeLessThanOrEqual(10); expect(r.status).toBe(quando === 'mai' ? 200 : quando === 'ultimo' ? 401 : 503);
  });
  it('la pausa del fornitore e la restituzione del credito viaggiano insieme al controllo finale', async () => {
    permessi = ['groq']; let n = 0; fa = () => ++n === 1 ? dice(MONCA) : stato(401); expect((await chiedi(D)).status).toBe(200); const f = db.filter((x) => x.nome === 'chiudi_api'); expect(f).toHaveLength(1); expect(f[0].corpo).toMatchObject({ p_utente: 'u', p_consegna: true, p_delta: -30 }); expect(Object.keys(f[0].corpo.p_pause)).toContain('fornitore:groq'); expect(db.some((x) => /metti_in_pausa|correggi_uso/.test(x.nome))).toBe(false);
    db = []; azzeraFreno(); fa = () => stato(500); expect((await chiedi(D)).status).toBe(503); expect(db.at(-1)).toMatchObject({ nome: 'chiudi_api', corpo: { p_consegna: false, p_delta: -30 } });
  });
});

describe('API40C-3: dopo una revoca non parte più nulla', () => {
  it('fra un motore di ricerca e l’altro, prima degli archivi e durante la risposta', async () => {
    for (const p of [['groq', 'cloudflare', 'web'], ['cloudflare', 'openrouter', 'web']]) for (const q of [CERCA, 'Cerca sul web gli studi su Boletus edulis', 'Cerca sul web com’era il sito repubblica.it nel 2005', 'Cerca sul web cosa dicono su Instagram del burro']) for (const esito of [500, 429, 401, 200]) {
      azzeraFreno(); viva = true; permessi = p; ordine = []; db = []; fuori = []; fa = (x) => { if (x.url.endsWith('/key')) return conto(); annulla(); return esito === 200 ? normale(x) : stato(esito); };
      const r = await chiedi(q), t = JSON.stringify([p, q, esito, ordine]); expect(r.status, t).toBe(401); expect(fuori.filter((x) => x.dopo), t).toEqual([]); expect(esterne(), t).toBeLessThanOrEqual(10);
    }
  });
  it('annullata prima di prenotare la ricerca', async () => { sulDb = (n) => { if (n.startsWith('prenota_ricerca')) annulla(); return null; }; expect((await chiedi(CERCA)).status).toBe(401); expect(fuori.filter((x) => !x.url.endsWith('/key'))).toEqual([]); });
  it('annullata mentre si controlla il conto di OpenRouter: la domanda non parte', async () => { permessi = ['openrouter']; fa = (x) => { if (x.url.endsWith('/key')) { annulla(); return conto(); } return dice(BUONA); }; expect((await chiedi(D)).status).toBe(401); expect(fuori.filter((x) => x.corpo.messages)).toEqual([]); });
});

it('tremila storie a caso: mai più di dieci richieste, mai un invio o una consegna dopo la revoca', async () => {
  let s = Number(process.env.SEME ?? 20261228); const dado = (n: number) => { s = (Math.imul(s, 1_103_515_245) + 12_345) >>> 0; return Math.floor((s / 4_294_967_296) * n); }; const uno = <T,>(l: readonly T[]) => l[dado(l.length)];
  const DOMANDE = [D, CERCA, 'Quanto fa 12 per 12?', 'Amanita phalloides è velenosa?', 'Cerca sul web gli studi su Boletus edulis', 'Cerca sul web cosa dicono su Instagram del burro', 'Cerca sul web com’era il sito repubblica.it nel 2005', `Riassumi: ${'parola '.repeat(1_600)}`]; const guai: string[] = []; let massimo = 0, revocate = 0, buone = 0;
  for (let i = 0; i < 3_000; i++) {
    azzeraFreno(); if (dado(2)) azzeraControlli(); viva = true; conWeb = dado(4) > 0; permessi = ['groq', 'cloudflare', 'openrouter', 'web', 'gemini'].filter(() => dado(4) > 0); ricordi = dado(2) ? [{ id: 1, tipo: 'fatto', testo: 'Ha un cane di nome Zorvex' }] : null; ordine = []; db = []; fuori = [];
    const quando = dado(3) ? 1 + dado(5) : 0; let n = 0, m = 0; const dove = uno(['fuori', 'db'] as const), q = uno(DOMANDE);
    fa = (x) => { if (dove === 'fuori' && ++n === quando) annulla(); if (x.url.endsWith('/key')) return uno([conto, conto, () => stato(500)])(); return uno([() => normale(x), () => dice(MONCA), () => dice(''), () => dice('<<<WEB x'), () => stato(500), () => stato(429), () => stato(401), () => stato(402), () => stato(404), () => Response.json({ choices: [{ message: { content: BUONA } }], usage: { cost: 1 } }), () => { throw new Error('rete'); }])(); };
    sulDb = (nome) => { if (dove === 'db' && /prenota|registra/.test(nome) && ++m === quando) annulla(); return /prenota|registra|chiudi|esiste|correggi|pausa/.test(nome) && !dado(25) ? stato(500) : null; };
    const r = await chiedi(q, Boolean(dado(2))); massimo = Math.max(massimo, esterne()); if (!viva) revocate++; if (r.status === 200) buone++;
    if (esterne() > 10 || fuori.some((x) => x.dopo) || (!viva && r.status === 200) || fuori.some((x) => /googleapis|sambanova/.test(x.chi))) guai.push(`${i} ${r.status} ${esterne()} ${viva} ${fuori.some((x) => x.dopo)} ${ordine.join(' ')}`);
  }
  expect(guai.slice(0, 5), `${guai.length} su 3000, massimo ${massimo}`).toEqual([]); expect(revocate).toBeGreaterThan(300); expect(buone).toBeGreaterThan(300);
}, 60_000);
