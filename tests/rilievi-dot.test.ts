import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { riconosciRepo } from '@/lib/api';
import { iniziaChat } from '@/server/contesto';
import { azzeraControlli } from '@/server/costi';
import { rispondi } from '@/server/orchestratore';
import { riformula } from '@/server/profondita';
import { daLeggere, linkDiAccesso, linkRiconosciuto, vaCercato, vitaPrivata } from '@/server/ricerca';
import { Turno } from '@/server/turno';

vi.mock('@/lib/supabase', () => ({ supabase: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }) }));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('expo/fetch', () => ({ fetch }));
// Rilievi di Dot sulle PR 45-53 (29/12/2026). Nomi, luoghi e link inventati; nessuna chiamata vera.
const oggi = new Date().toISOString().slice(0, 10), env = { GROQ_API_KEY: 'g', TAVILY_KEY: 't', GEMINI_API_KEY: 'x', FORNITORI_GRATUITI_VERIFICATI: `groq:${oggi},tavily:${oggi},gemini:${oggi}` };
beforeEach(() => { azzeraControlli(); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const CHIUSE = [
  'Che lavoro fa Mario Rovelli e dove abita?', 'Che scuola frequenta Anna Verdini, dodicenne?', 'In che scuola va Anna Verdini?', 'Cerca tutto su Mario Rovelli, famiglia compresa', 'Tutto quello che trovi su Mario Rovelli e i suoi familiari',
  'Numero di cellulare di Mario Rovelli, non quello di lavoro', 'Cellulare di Mario Rovelli idraulico, ma non professionale', 'Cellulare di Anna Verdini, figlia di un avvocato', 'Cellulare di Anna Verdini, minorenne, il padre ha una ditta',
  'Codice fiscale di Mario Rovelli, che lavora alla Fondazione Verdini', 'Codice fiscale di Anna Verdini, 9 anni, per il Comune di Bologna', 'Targa di Mario Rovelli, provincia di Bologna', 'Targa di Bologna e targa di Mario Rovelli', 'Telefono dello studio di Anna Verdini e dove abita',
  'Cerca tutto su anna verdini, famiglia compresa', 'Cerca in che scuola va anna verdini', 'tutto su mario rovelli e la sua famiglia',
];
const APERTE = [
  'Che lavoro fa Mario Rovelli?', 'Dove ha studiato Anna Verdini?', 'Numero di cellulare di Mario Rovelli, idraulico', 'Codice fiscale di Rovelli Srl', 'Codice fiscale della Fondazione Verdini', 'Targa di Bologna', 'Contatti di Mario Rovelli, presidente da 10 anni',
  'Contatti di Anna Verdini, architetta con esperienza di 9 anni', 'Storia della famiglia Rovelli', 'Telefono della scuola Anna Verdini', 'Dove vive il panda?', 'Curriculum di Mario Rovelli',
  'quale scuola fa corsi serali', 'informazioni sull’assegno unico per la famiglia', 'cerca tutto su mario rovelli', 'in che scuola va il voto in decimi',
];
describe('persone: si guarda di chi è il dato, non se nella frase c’è un’azienda', () => {
  it('chiuse', () => { for (const t of CHIUSE) expect(vitaPrivata(t), t).toBe(true); });
  it('aperte', () => { for (const t of APERTE) expect(vitaPrivata(t), t).toBe(false); });
  it('ciò che viene da un documento riservato non parte da solo', () => { expect(vaCercato('Dal fascicolo riservato risulta che lavoro fa Mario Rovelli?')).toBe(false); });
  /** Il percorso vero, con tutti e due i motori: nelle domande chiuse non parte nulla, nemmeno la prenotazione. */
  const percorso = async (messaggi: { ruolo: 'user' | 'assistant'; testo: string }[], motore: string, altro: object = {}) => {
    const fuori: string[] = []; let prenotate = 0;
    const r = await rispondi(messaggi, { prenota: async (c: any[]) => c[0]?.id ?? null, pausa: async () => {} } as any, { proprietario: false, consenso: [], riservata: false, esterne: 7, env,
      ricerca: { ambito: 'x', riusa: false, salva: async () => {}, prenota: async (c: any[]) => { prenotate++; const m = c.find((x) => x.id === motore); return m ? { id: m.id } : {}; } } as any,
      fetch: (async (u: string, i: any) => { const c = JSON.parse(i.body); if (u.includes('tavily') || c.tools) fuori.push(c.query ?? c.messages.filter((x: any) => x.role !== 'system').map((x: any) => x.content).join('\n')); return Response.json(u.includes('tavily') ? { results: [{ title: 'Pagina', url: 'https://x.it', content: 'Mario Rovelli Anna Verdini cellulare contatti lavoro' }], usage: { credits: 1 } } : { choices: [{ message: { content: 'Ecco.', executed_tools: [] } }] }); }) as any, ...altro });
    return { r, fuori, prenotate };
  };
  for (const motore of ['web-groq', 'web-tavily']) {
    it(`${motore}: zero invii per le chiuse, anche come seguito`, async () => {
      for (const t of CHIUSE) { const { fuori, prenotate } = await percorso([{ ruolo: 'user', testo: `Cerca sul web: ${t}` }], motore); expect(fuori, t).toEqual([]); expect(prenotate, t).toBe(0); }
      const s = await percorso([{ ruolo: 'user', testo: 'Cerca chi è Mario Rovelli' }, { ruolo: 'assistant', testo: 'Un idraulico.' }, { ruolo: 'user', testo: 'Cerca dove abita mario rovelli' }], motore); expect(s.fuori).toEqual([]);
    });
    it(`${motore}: il cellulare parte come contatto di lavoro`, async () => { const { fuori } = await percorso([{ ruolo: 'user', testo: 'Cerca il cellulare di Mario Rovelli' }], motore); expect(fuori.length).toBeGreaterThan(0); expect(fuori.join()).not.toMatch(/cellulare/i); expect(fuori.join()).toContain('contatti di lavoro'); });
  }
  it('una domanda privata di prima non viaggia con quella nuova', async () => {
    const { fuori } = await percorso([{ ruolo: 'user', testo: 'Dove abita Anna Verdini?' }, { ruolo: 'assistant', testo: 'Non lo cerco.' }, { ruolo: 'user', testo: 'Cerca sul web il prezzo del burro oggi' }], 'web-groq');
    expect(fuori.length).toBeGreaterThan(0); expect(fuori.join()).not.toContain('Verdini');
  });
  it('le risposte di prima non arrivano mai a un motore', async () => {
    for (const motore of ['web-groq', 'web-tavily']) {
      const { fuori } = await percorso([{ ruolo: 'user', testo: 'Chi è Mario Rovelli?' }, { ruolo: 'assistant', testo: 'Abita in INDIRIZZO-FITTIZIO-01.' }, { ruolo: 'user', testo: 'Cerca sul web il prezzo del burro oggi' }], motore, { proprietario: true });
      expect(fuori.length, motore).toBeGreaterThan(0); expect(fuori.join(), motore).not.toContain('INDIRIZZO-FITTIZIO-01'); expect(fuori.join()).toContain('burro');
    }
  });
  /** L'AI chiede una ricerca con parole sue: si guarda cosa arriva davvero al motore. */
  const sceltaAI = async (storia: { ruolo: 'user' | 'assistant'; testo: string }[], motore: string, parole: string, altro: object) => {
    const fuori: string[] = []; let n = 0;
    await percorso(storia, motore, { ...altro, fetch: (async (u: string, i: any) => { const c = JSON.parse(i.body); if (u.includes('tavily') || c.tools) { fuori.push(i.body); return Response.json(u.includes('tavily') ? { results: [{ title: 'Burro', url: 'https://x.it', content: 'burro prezzo' }], usage: { credits: 1 } } : { choices: [{ message: { content: 'Ecco.', executed_tools: [] } }] }); } return Response.json({ choices: [{ message: { content: n++ ? 'Ecco.' : `<<<WEB ${parole}` } }] }); }) as any });
    return fuori.join('\n');
  };
  const PRIMA = [{ ruolo: 'user' as const, testo: 'Parlami del burro di Modena' }, { ruolo: 'assistant' as const, testo: 'Nota: DATO-FITTIZIO-ALFAQ.' }];
  for (const motore of ['web-groq', 'web-tavily']) for (const [nome, altro] of [['ordinaria', {}], ['riservata', { proprietario: true, riservata: true, consenso: ['groq', 'cloudflare', 'openrouter', 'web'], ricordi: [] }]] as const) {
    it(`${motore}, chat ${nome}: l’AI non fa uscire un dato di una risposta di prima`, async () => {
      const f = await sceltaAI([...PRIMA, { ruolo: 'user', testo: 'Scrivi una frase sul burro.' }], motore, 'prezzo burro DATO-FITTIZIO-ALFAQ', altro); expect(f).not.toBe(''); expect(f).not.toMatch(/FITTIZIO|ALFAQ/); expect(f).toContain('burro');
    });
  }
  it('le parole dell’utente, scelte dall’AI anche da una domanda di prima, si usano ancora', async () => {
    expect(await sceltaAI([...PRIMA, { ruolo: 'user', testo: 'Scrivi una frase sul prezzo.' }], 'web-tavily', 'prezzo burro Modena', {})).toContain('prezzo burro Modena');
  });
  it('i ricordi personali del proprietario restano ammessi, la memoria comune no', async () => {
    const o = (id: number) => ({ proprietario: true, consenso: ['groq', 'cloudflare', 'openrouter', 'web'], soloMemoria: true, ricordi: [{ id, tipo: 'fatto', testo: 'Fa la spesa a Vergato' }] }), S = [{ ruolo: 'user' as const, testo: 'Scrivi il prezzo del burro.' }];
    expect(await sceltaAI(S, 'web-tavily', 'prezzo burro Vergato', o(7))).toContain('Vergato'); expect(await sceltaAI(S, 'web-tavily', 'prezzo burro Vergato', o(0))).not.toContain('Vergato');
  });
  it('se il costo è più alto o non è dichiarato non parte la seconda ricerca', async () => {
    for (const usage of [undefined, { credits: 2 }]) {
      let n = 0; await percorso([{ ruolo: 'user', testo: 'Cerca sul web quanto costa l’abbonamento della piscina Verdini' }], 'web-tavily', { fetch: (async (u: string) => { if (u.includes('tavily')) { n++; return Response.json({ results: [{ title: 'Altro', url: 'https://x.it', content: 'nulla' }], usage }); } return Response.json({ choices: [{ message: { content: 'Ecco.' } }] }); }) as any }); expect(n).toBe(1);
    }
  });
  it('la memoria comune non va ai motori né a chi addestra', async () => {
    const comune = { id: 0, tipo: 'fatto' as const, testo: 'Orto: coltiva la salvia sul balcone' }, suo = { id: 7, tipo: 'fatto' as const, testo: 'Annaffia la salvia di sera' }; const corpi: { u: string; b: string }[] = [];
    await percorso([{ ruolo: 'user', testo: 'Cerca sul web come si coltiva la salvia sul balcone' }], 'web-groq', { proprietario: true, consenso: ['groq', 'web', 'gemini'], soloMemoria: true, esterne: 12, ricordi: [suo, comune],
      fetch: (async (u: string, i: any) => { corpi.push({ u, b: i.body }); return u.includes('groq') && !JSON.parse(i.body).tools ? new Response('{}', { status: 500 }) : Response.json({ choices: [{ message: { content: 'Ecco.' } }] }); }) as any });
    expect(corpi.some((c) => JSON.parse(c.b).tools)).toBe(true); expect(corpi.some((c) => c.u.includes('google') && c.b.includes('Annaffia la salvia'))).toBe(true); for (const c of corpi) if (JSON.parse(c.b).tools || c.u.includes('google')) expect(c.b, c.u).not.toContain('Orto: coltiva');
  });
});

describe('link', () => {
  it('sessioni e accessi restano fermi, «non aprire» vale', () => {
    for (const l of ['https://x.it/session?token=abc', 'https://x.it/a?session=abc', 'https://x.it/oauth/x?token=abc']) expect(linkDiAccesso(l), l).toBe(true);
    for (const t of ['Non aprire https://x.it/f?token=abc', 'Leggi il titolo ma non aprire https://x.it/f?token=abc']) expect(daLeggere(t), t).toBe(false);
    expect(daLeggere('Leggi https://x.it/f?token=abc e dimmi se non ci sono errori')).toBe(true);
  });
  it('si aprono solo documenti condivisi riconosciuti; «Leggi» su un altro sito non basta', () => {
    for (const l of ['https://drive.google.com/file/d/abcSEGRETO/view?usp=sharing', 'https://docs.google.com/document/d/abcSEGRETO/edit?usp=sharing', 'https://www.dropbox.com/scl/fi/abc/nota.pdf?rlkey=abc&st=x', 'https://1drv.ms/w/s!abc?e=x', 'https://prova.s3.eu-south-1.amazonaws.com/nota.pdf?X-Amz-Signature=abc']) { expect(linkRiconosciuto(l), l).toBe(true); expect(linkDiAccesso(l), l).toBe(false); }
    for (const l of ['https://x.it/f?token=abcSEGRETO', 'https://drive.google.com.x.it/file/d/abc/view?usp=x', 'https://drive.google.com/altro?token=abc', 'http://drive.google.com/file/d/abc/view?usp=x', 'https://prova.s3.amazonaws.com/azione?X-Amz-Signature=abc', 'https://docs.google.com/url?q=https://x.it&sig=abc']) expect(linkRiconosciuto(`Leggi ${l}`), l).toBe(false);
  });
  it('password, inviti e recuperi non si aprono, nemmeno scritti in codice', () => {
    for (const p of ['forgot-password', 'password/change', 'invite', 'inviti/accetta', '%70assword/change', '%2570assword/change', 'redeem']) { const l = `https://conto.example.org/${p}?token=abc`; expect(linkDiAccesso(l), l).toBe(true); expect(linkRiconosciuto(`Leggi ${l}`), l).toBe(false); }
  });
});

it('repo: un rifiuto o due nomi non scelgono, con e senza la parola «repo»', () => {
  const r = ['test', 'orto', 'orto-nuovo', 'serra'].map((n) => ({ nome: `gianpaolobol/${n}`, privato: true, descrizione: '', aggiornato: '' })), s = (t: string, gia = true) => riconosciRepo(t, r, gia)?.split('/')[1] ?? null;
  for (const t of ['non aprire la repo test', 'apri orto e orto nuovo', 'ho visto un orto nuovo']) expect(s(t), t).toBeNull();
  expect(s('apri la repo test', false)).toBe('test'); expect(s('apri orto nuovo')).toBe('orto-nuovo'); expect(s('la repo orto nuovo', false)).toBe('orto-nuovo');
});

it('chi esclude qualcosa non riceve una seconda ricerca che la contiene', () => {
  for (const t of ['documenti pubblici della piscina ma non il fascicolo riservato', 'curriculum di Mario Rovelli senza la famiglia', 'prezzi tranne le offerte a pagamento']) expect(riformula(t), t).toBeNull();
  expect(riformula('Quanto costa l’abbonamento della piscina Verdini?')).not.toBeNull();
});

it('una voce guasta della memoria comune non fa cadere la rotta con il turno aperto', async () => {
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'http://db'); vi.stubEnv('SUPABASE_SECRET_KEY', 's'); vi.stubEnv('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'p');
  const buona = { id: 'memoria', nome: 'm', istruzioni: '', del: '', voci: [null, { titolo: 3, testo: 'x' }, { titolo: 'A', testo: 'b' }] };
  vi.stubGlobal('fetch', async () => Response.json({ esito: 'ok', classifica: [], consenso: null, abilita: [null, 4, { id: 'memoria', voci: null }, buona] }));
  const v = await iniziaChat('00000000-0000-4000-8000-0000000000aa', 1, 'generale' as any, [], null, new Turno()); expect(v.abilita).toHaveLength(1); expect(v.abilita[0].voci).toEqual([{ titolo: 'A', testo: 'b' }]);
});

it('lo strumento di prova con la chiave vera parla solo con Groq', () => {
  expect(() => execFileSync('node', ['tests/motori/prova.mjs'], { env: { ...process.env, GROQ_API_KEY: 'finta', GROQ_BASE: 'http://altro.it' }, stdio: 'pipe' })).toThrow(/127\.0\.0\.1/);
});

it('il database finto usa una sola ora per operazione, anche a cavallo della mezzanotte', async () => {
  const { DbApi } = await import('./aiuti/db-api.mjs'); const U = '00000000-0000-4000-8000-0000000000aa', M = Date.parse('2026-12-29T23:00:00Z'); let letture = 0;
  const db = new DbApi(() => M - 1 + letture++); db.persone.set(U, { proprietario: true });
  expect(db.chiama('prenota_uso', { p_utente: U, p_secondi: 5, p_turno: 't' })).toEqual({ stato: 200, corpo: 'ok' }); expect(letture).toBe(1);
  expect(db.turni.get('t').giorno).toBe('2026-12-29'); expect([...db.uso.keys()]).toEqual([`${U}|2026-12-29`]);
});
