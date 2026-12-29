import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/chat+api';
import { conAllegato } from '@/lib/opere';
import { azzeraControlli } from '@/server/costi';
import { TESTO_RISULTATI, scegli } from '@/server/profondita';
import { linkDiAccesso, risultatiTavily } from '@/server/ricerca';

const giorno = new Date().toISOString().slice(0, 10), SI = { versione: 3, permessi: ['groq', 'cloudflare', 'openrouter', 'web', 'voce', 'foto', 'immagini'] };
let ricordi: { id: number; tipo: string; testo: string }[] = [];
let email = 'io@x.it', fuori: { url: string; corpo: any }[] = [], esterne = 0, ai = () => 'Ecco la risposta.';
beforeEach(() => {
  azzeraControlli(); ricordi = []; email = 'io@x.it'; fuori = []; esterne = 0; ai = () => 'Ecco la risposta.';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', GROQ_API_KEY: 'g', TAVILY_KEY: 'tv', FORNITORI_GRATUITI_VERIFICATI: `groq:${giorno},tavily:${giorno}` })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    esterne++;
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email, email_confirmed_at: '2026-01-01' });
    if (url.includes('/ricordi')) return Response.json(ricordi);
    const a = init?.body ? JSON.parse(String(init.body)) : null;
    if (url.includes('/rpc/')) {
      const nome = url.split('/').at(-1)!;
      if (nome === 'inizia_chat') return Response.json({ esito: 'ok', classifica: [], consenso: SI });
      if (nome === 'consenso_ancora') return Response.json(false);
      if (nome === 'prenota_modello') return Response.json(a.p_candidati?.[0]?.id ?? null);
      if (nome === 'prenota_ricerca') return Response.json(a.p_candidati?.[0] ? { id: a.p_candidati[0].id } : {});
      return new Response(null, { status: 204 });
    }
    fuori.push({ url, corpo: a });
    if (url.includes('tavily')) return Response.json({ results: [{ title: 'Pagina', url: 'https://esempio.it/a', content: 'Testo', raw_content: 'Testo della pagina. '.repeat(20) }], usage: { credits: 1 } });
    return Response.json({ choices: [{ message: { content: ai() } }] });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
const vai = async (testo: string, altro: object = {}) => {
  const r = await POST(new Request('http://app/api/chat', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ messaggi: [{ ruolo: 'user', testo }], web: true, riservata: false, ...altro }) }));
  expect(esterne).toBeLessThanOrEqual(10);
  return { stato: r.status, ...(await r.json()) } as any;
};
const motore = () => fuori.filter((c) => c.url.includes('tavily') || c.corpo.tools), alle = () => fuori.filter((c) => !motore().includes(c));
const turni = (nome: string) => vi.mocked(fetch).mock.calls
  .filter(([url]) => String(url).endsWith('/rpc/' + nome))
  .map(([, init]) => JSON.parse(String(init?.body)));
const CHIAVE = 'https://drive.google.com/file/d/abcSEGRETO/view?usp=sharing';

describe('web senza freni per il proprietario', () => {
  it('legge un link di condivisione che ha incollato; alle AI la chiave non arriva', async () => {
    const r = await vai(`Riassumi ${CHIAVE}`);
    expect(turni('inizia_chat')[0].p_testo).not.toContain('abcSEGRETO');
    expect(r.web).toBe(true); expect(motore()).toHaveLength(1); expect(motore()[0].corpo.urls).toEqual([CHIAVE]);
    expect(alle().length).toBeGreaterThan(0); expect(JSON.stringify(alle())).not.toContain('SEGRETO');
  });
  it.each(['session?sid=abc', 'a?sid=abc', 'a?session=abc'])('trattiene %s anche senza ricerca web', async (percorso) => {
    for (const web of [true, false]) {
      esterne = 0;
      const r = await vai(`Leggi https://example.invalid/${percorso}`, { web });
      expect(r.testo).toContain('chiave personale');
      expect(r.web).toBe(false);
      const aperto = turni('inizia_chat').at(-1);
      expect(aperto.p_testo).toBe('Leggi https://example.invalid/[link privato tolto]');
      expect(turni('fine_turno').at(-1).p_turno).toBe(aperto.p_turno);
      expect(fuori).toEqual([]);
    }
  });
  it('oscura il link prima del taglio delle ultime 3.000 battute per la RPC', async () => {
    await vai('Leggi https://example.invalid/a?sid=' + 'x'.repeat(3100));
    expect(turni('inizia_chat')[0].p_testo).toBe('Leggi https://example.invalid/[link privato tolto]');
    expect(fuori).toEqual([]);
  });
  it('non inoltra il link di accesso del turno precedente', async () => {
    ricordi = [{ id: 1, tipo: 'fatto', testo: 'Studio la fotosintesi nelle piante.' }];
    const testo = 'Spiegami la fotosintesi in due frasi.';
    await vai(testo, { web: false, memoria: true, messaggi: [
      { ruolo: 'user', testo: 'Leggi https://example.invalid/a?sid=abc' },
      { ruolo: 'assistant', testo: 'Link trattenuto.' },
      { ruolo: 'user', testo },
    ] });
    expect(alle().length).toBeGreaterThan(0);
    expect(JSON.stringify(fuori)).not.toContain('sid=abc');
    expect(turni('inizia_chat')[0].p_testo).toBe(`Leggi https://example.invalid/[link privato tolto]\n${testo}`);
  });
  it('un invitato no, e i link che aprono un account mai', async () => {
    email = 'amico@x.it'; expect((await vai(`Riassumi ${CHIAVE}`)).testo).toContain('chiave personale'); expect(fuori).toEqual([]);
    email = 'io@x.it';
    for (const l of ['https://x.it/reset?token=abc', 'https://x.it/a?access_token=abc', 'https://x.it/verify/550e8400-e29b-41d4-a716-446655440000', 'https://x.it/?api_key=abc', 'https://x.it/forgot-password?token=abc', 'https://x.it/password/change?token=abc', 'https://x.it/invite?token=abc', 'https://x.it/%70assword/change?token=abc']) { esterne = 0; fuori = []; expect(linkDiAccesso(l), l).toBe(true); expect((await vai(`Leggi ${l}`)).testo, l).toContain('chiave personale'); expect(fuori, l).toEqual([]); }
  });
  it('un link con una chiave su un sito non riconosciuto resta fermo anche con «Leggi»', async () => {
    for (const l of ['https://x.it/f?token=abcSEGRETO', 'https://drive.google.com/altro?token=abcSEGRETO']) { esterne = 0; fuori = []; expect((await vai(`Leggi ${l}`)).testo, l).toContain('chiave personale'); expect(fuori, l).toEqual([]); }
  });
  it('in una chat con GitHub si cerca: parte solo la domanda, il codice resta fra le AI', async () => {
    const r = await vai('Cerca sul web l’ultima versione di Expo', { fonti: 'config.ts\nconst nomeInterno = 42', github: true });
    expect(r.web).toBe(true); expect(motore().length).toBeGreaterThan(0); expect(motore().length).toBeLessThanOrEqual(2); expect(motore().every((c) => c.url.includes('tavily'))).toBe(true); expect(JSON.stringify(motore())).not.toContain('nomeInterno');
    expect(JSON.stringify(alle())).toContain('nomeInterno');
  });
  it('se la chiede l’AI che ha davanti il codice, le parole restano quelle dell’utente', async () => {
    let n = 0; ai = () => (n++ ? 'Fatto.' : '<<<WEB nomeInterno 42'); await vai('Questa libreria è ancora mantenuta?', { fonti: 'config.ts\nconst nomeInterno = 42', github: true });
    expect(motore()).toHaveLength(1); expect(JSON.stringify(motore())).not.toContain('nomeInterno');
  });
  it('dopo un file si cerca senza dire «cerca sul web»; il contenuto del file non parte', async () => {
    const t = conAllegato('Che tempo fa domani a Modena?', { id: 'abc123xyz', tipo: 'pagina', nome: 'riservato.dxf', scheda: 'Titolo: SEGRETO' });
    const r = await vai(t); expect(r.web).toBe(true); expect(motore().length).toBeGreaterThan(0); expect(motore().length).toBeLessThanOrEqual(2); expect(motore().every((c) => c.url.includes('tavily'))).toBe(true); expect(JSON.stringify(motore())).not.toMatch(/SEGRETO|riservato\.dxf/); expect(JSON.stringify(alle())).toContain('SEGRETO');
    email = 'amico@x.it'; fuori = []; esterne = 0; await vai(t); expect(motore()).toEqual([]);
  });
  it('il nome del file non fa partire nulla, nemmeno verso gli archivi', async () => {
    for (const [d, nome] of [['Cosa contiene?', 'logo.stl'], ['Spiegami questo STL', 'notizie di oggi.stl'], ['Com’è fatto?', 'orari biblioteca domani.pdf']]) { fuori = []; esterne = 0; await vai(conAllegato(d, { id: 'abc123xyz', tipo: 'solido', nome, scheda: 'Modello 3D' })); expect(fuori.every((c) => c.corpo?.model && !c.corpo.tools), d).toBe(true); expect(fuori).toHaveLength(1); }
  });
  it('«non cercare» ferma tutto anche qui', async () => {
    await vai('Non cercare sul web: che tempo fa domani a Modena?', { fonti: 'config.ts', github: true }); expect(motore()).toEqual([]);
  });
});

it('dieci risultati al motore, e insieme non superano ciò che le AI gratuite leggono', async () => {
  await vai('Cerca sul web l’ultima versione di Expo', { fonti: 'config.ts', github: true }); expect(motore()[0].corpo).toMatchObject({ max_results: 10, search_depth: 'basic', auto_parameters: false });
  const di = (n: number) => scegli(risultatiTavily({ results: Array.from({ length: n }, (_, i) => ({ title: 't', url: `https://x.it/${i}`, content: 'a'.repeat(3_000), raw_content: 'b'.repeat(90_000) })) }), 'versione Expo');
  expect(di(14)).toHaveLength(10); expect(di(14).reduce((s, f) => s + f.testo.length, 0)).toBeLessThanOrEqual(TESTO_RISULTATI);
});

it('K2 revoca web dopo lo snapshot, nessun invio all’archivio', async () => {
  const r = await vai('Trova un audiolibro di Xantopo per il progetto inventato', { riservata: true });
  expect(turni('consenso_ancora').length).toBeGreaterThan(0);
  expect(fuori).toEqual([]);
  expect(r.web).toBe(false);
  expect(r.testo).toContain('permesso');
});
const richiestaFlusso = () => new Request('http://app/api/chat', { method: 'POST',
  headers: { authorization: 'Bearer t', accept: 'application/x-gian-chat' },
  body: JSON.stringify({ messaggi: [{ ruolo: 'user', testo: 'Scrivi un breve racconto su un abete.' }], web: false, memoria: false, riservata: false }),
});
it('annulla mentre attende l’accesso prima di aprire il turno', async () => {
  let libera!: () => void;
  vi.mocked(fetch).mockImplementationOnce(() => new Promise(ok => {
    libera = () => ok(Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email, email_confirmed_at: '2026-01-01' }));
  }));
  const r = await POST(richiestaFlusso());
  await r.body!.cancel();
  libera();
  await new Promise(ok => setTimeout(ok, 20));
  expect(vi.mocked(fetch).mock.calls).toHaveLength(1);
});
it('annulla durante il modello, senza nuovi tentativi e con una sola chiusura', async () => {
  const mock = vi.mocked(fetch), prima = mock.getMockImplementation()!;
  let invii = 0;
  mock.mockImplementation((url, init) => {
    if (String(url).startsWith('http://db')) return prima(url, init);
    invii++;
    return new Promise((_, no) => init!.signal!.addEventListener('abort', () => no(new Error('stop'))));
  });
  const r = await POST(richiestaFlusso());
  await vi.waitFor(() => expect(invii).toBe(1));
  await r.body!.cancel();
  await vi.waitFor(() => expect(turni('fine_turno')).toHaveLength(1));
  expect(turni('fine_turno')[0].p_delta).toBe(-30);
  expect(invii).toBe(1);
  expect(turni('prenota_modello')).toHaveLength(1);
});
