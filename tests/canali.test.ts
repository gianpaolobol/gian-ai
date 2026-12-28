import { TUTTI } from './aiuti/consenso';
import { describe, expect, it, vi } from 'vitest';
import { TEMI, conVoci, interroga, paroleTema, passatoDi, sfoglia, temaDi } from '@/server/canali';
import { rispondi, type Quote } from '@/server/orchestratore';

const T = (t: string) => temaDi(t)?.id;
describe('riconosce l’archivio giusto', () => {
  it('un tema per domanda', () => {
    for (const [d, id] of [['Trova un audiolibro di Pinocchio', 'audiolibri'], ['podcast sull’architettura', 'podcast'], ['cercami dei libri di Palladio', 'libri'], ['modello 3D delle Due Torri', 'modelli-3d'], ['cosa dice il D.Lgs 81/2008?', 'leggi'], ['documenti dell’archivio di Stato di Bologna sul catasto gregoriano', 'archivi'], ['open data sugli alberi di Bologna', 'dati-aperti'], ['studi scientifici sulle amatossine', 'studi'], ['dipinti di Morandi', 'arte'], ['cosa dicono su Bluesky di Bologna', 'reti-aperte'], ['radio locali di Bologna', 'radio'], ['video su YouTube di porcini', 'youtube'], ['foto libere di portici', 'immagini']] as const) expect(T(d), d).toBe(id);
  });
  it('non si intromette in ciò che non è una ricerca', () => {
    for (const d of ['ciao', 'Scrivi un libro per bambini', 'Riassumi questo libro', 'Hai accesso a YouTube?', 'Perché non riesci a cercare podcast?', 'Quanto costa il PLA?', 'Che tempo fa domani?', `libri ${'x '.repeat(300)}`]) expect(T(d), d).toBeUndefined();
  });
  it('manda parole, non frasi, senza recapiti', () => {
    const p = (d: string) => paroleTema(d, temaDi(d)!);
    expect(p('Trovami un audiolibro di Pinocchio in italiano')).toBe('Pinocchio italiano');
    expect(p('studi scientifici sulle amatossine, rispondi a io@x.it o 333 123 4567')).toBe('amatossine rispondi');
  });
  it('il passato vuole un sito', () => {
    expect(passatoDi('Com’era il sito comune.bologna.it nel 2005?')).toEqual({ sito: 'comune.bologna.it', anno: '2005' });
    expect(passatoDi('vecchie versioni di https://www.repubblica.it/')).toMatchObject({ anno: null });
    for (const d of ['com’era Bologna nel 1950?', 'apri comune.bologna.it', 'la vecchia versione di relazione.pdf', 'com’era http://nas.local nel 2010']) expect(passatoDi(d), d).toBeNull();
  });
});

const finto = (mappa: [RegExp, unknown][]) => vi.fn(async (url: string, _i?: RequestInit) => { const v = mappa.find(([r]) => r.test(url))?.[1]; return v === undefined ? new Response('no', { status: 500 }) : typeof v === 'string' ? new Response(v) : Response.json(v); }) as any;
describe('letture', () => {
  it('unisce due fonti, regge un guasto e un dato storto', async () => {
    const f = finto([[/openlibrary/, { docs: [{ title: 'I quattro libri', key: '/works/1', author_name: ['Palladio'], ebook_access: 'public' }, { key: null }] }]]);
    const r = await interroga(temaDi('libri di Palladio')!, 'libri di Palladio', f);
    expect(r).toEqual({ usate: 2, voci: [{ titolo: 'I quattro libri', url: 'https://openlibrary.org/works/1', testo: 'Palladio · si legge gratis' }] });
    for (const t of TEMI) expect((await interroga(t, 'Bologna bluesky mastodon funghi milano emilia prova', finto([[/./, { strano: [null, 3] }]]), { YOUTUBE_KEY: 'k' })).voci, t.id).toEqual([]);
  });
  it('YouTube resta spento senza chiave e la chiave non sta nell’indirizzo', async () => {
    const t = temaDi('video YouTube di porcini')!;
    expect((await interroga(t, 'video YouTube di porcini', finto([]))).usate).toBe(0);
    const f = finto([[/googleapis/, { items: [{ id: { videoId: 'abc' }, snippet: { title: 'Porcini', channelTitle: 'Bosco', publishedAt: '2026-10-01T00:00:00Z', description: 'd' } }] }]]);
    expect((await interroga(t, 'video YouTube di porcini', f, { YOUTUBE_KEY: 'segreta' })).voci[0].url).toBe('https://www.youtube.com/watch?v=abc');
    expect(f.mock.calls[0][0]).not.toContain('segreta'); expect(f.mock.calls[0][1].headers['x-goog-api-key']).toBe('segreta');
  });
  it('Wayback sceglie la copia più vicina all’anno', async () => {
    const f = finto([[/cdx/, [['timestamp', 'original'], ['19961101064625', 'http://a.it/'], ['20060101000000', 'http://a.it/']]], [/web\/20060101000000id_/, '<html><script>no()</script><p>Benvenuti &amp; ciao</p>']]);
    const r = await sfoglia({ sito: 'a.it', anno: '2005' }, f);
    expect(r.usate).toBe(2); expect(r.voci[0]).toEqual({ titolo: 'a.it, copia del 01/01/2006', url: 'https://web.archive.org/web/20060101000000/http://a.it/', testo: 'Benvenuti & ciao' }); expect(r.voci[1].testo).toContain('01/11/1996');
  });
  it('i collegamenti li scrive la struttura', () => expect(conVoci('Ecco.', [{ titolo: 'A [x]', url: 'https://a.it/(b)', testo: '' }])).toBe('Ecco.\n\n- [A x](https://a.it/%28b%29)'));
});

describe('nel percorso della chat', () => {
  const giorno = new Date().toISOString().slice(0, 10);
  const env = { GROQ_API_KEY: 'g', TAVILY_KEY: 't', FORNITORI_GRATUITI_VERIFICATI: `groq:${giorno},tavily:${giorno}` };
  const vai = async (testo: string, mappa: [RegExp, unknown][]) => {
    const f = finto([...mappa, [/groq.*chat/, { choices: [{ message: { content: 'Ecco cosa ho trovato.' } }] }]]); let rpc = 0;
    const quote: Quote = { prenota: async (c) => { rpc++; return c[0]?.id ?? null; }, pausa: async () => {} };
    const ricerca = { ambito: '00000000-0000-4000-8000-0000000000aa', prenota: vi.fn(async (c: any[]) => { rpc++; return { id: c[0]?.id }; }), salva: async () => { rpc++; }, riusa: true };
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await rispondi([{ ruolo: 'user', testo }], quote, { proprietario: false, consenso: TUTTI, env, fetch: f, ricerca, esterne: 6, ricordi: [{ id: 1, tipo: 'fatto', testo: 'Vive in via Segreta' } as any] });
    expect(rpc + f.mock.calls.length).toBeLessThanOrEqual(6);
    // I ricordi li riceve chi scrive la risposta, mai gli archivi o i motori di ricerca.
    expect(JSON.stringify(f.mock.calls.filter(([u]: any) => !String(u).includes('api.groq.com')))).not.toContain('via Segreta'); const scritte = f.mock.calls.filter(([u]: any) => String(u).includes('api.groq.com')); if (scritte.length) expect(JSON.stringify(scritte)).toContain('via Segreta');
    return { r, f, ricerca };
  };
  it('con dati riservati gli archivi seguono la restrizione dell’amministratore e il permesso', async () => {
    for (const [consenso, extra, chiede] of [[['groq', 'web'], { DESTINATARI_RISERVATI: 'groq' }, false], [['groq'], {}, true]] as const) {
      const f = finto([[/./, { choices: [{ message: { content: 'Ecco.' } }] }]]), quote: Quote = { prenota: async (c) => c[0]?.id ?? null, pausa: async () => {} };
      const r = await rispondi([{ ruolo: 'user', testo: 'Trova un audiolibro di Pinocchio' }], quote, { proprietario: true, consenso, env: { ...env, ...extra }, fetch: f, ricerca: { ambito: '00000000-0000-4000-8000-0000000000aa', prenota: async (c: any[]) => ({ id: c[0]?.id }), salva: async () => {}, riusa: true } as any, esterne: 6, ricordi: [{ id: 1, tipo: 'fatto', testo: 'x' } as any] });
      expect(Boolean(r.chiediWeb)).toBe(chiede); expect(f.mock.calls.every(([u]: any) => String(u).includes('api.groq.com'))).toBe(true); if (chiede) expect(f.mock.calls).toHaveLength(0);
    }
  });
  it('banca dati: nessun credito dei motori, collegamenti diretti', async () => {
    const { r, ricerca } = await vai('Trova un audiolibro di Pinocchio', [[/archive\.org/, { response: { docs: [{ identifier: 'pin', title: 'Pinocchio' }] } }]]);
    expect(ricerca.prenota).not.toHaveBeenCalled(); expect(r.web).toBe(true); expect(r.testo).toBe('Ecco cosa ho trovato.\n\n- [Pinocchio](https://archive.org/details/pin)');
  });
  it('se la banca dati è muta, Tavily cerca prima nei siti del tema', async () => {
    const { r, f } = await vai('libri di Palladio', [[/tavily/, { results: [{ title: 'L', url: 'https://liberliber.it/p', content: 'Palladio' }] }]]);
    const corpo = JSON.parse(f.mock.calls.find((c: any) => /tavily/.test(c[0]))[1].body); expect(corpo).toMatchObject({ include_domains_mode: 'prefer' }); expect(corpo.include_domains).toContain('liberliber.it'); expect(r.testo).toContain('liberliber.it');
  });
  it('copie trovate ma non leggibili: dà i collegamenti senza chiamare un’AI', async () => {
    const { r, f } = await vai('Com’era esempio.it nel 2005?', [[/cdx/, [['timestamp', 'original'], ['20050101000000', 'http://esempio.it/']]]]);
    expect(r.testo).toContain('(https://web.archive.org/web/20050101000000/http://esempio.it/)'); expect(r.web).toBe(true); expect(f.mock.calls).toHaveLength(2);
  });
  it('senza copie del passato lo dice, non descrive il sito di oggi', async () => {
    const { r, f } = await vai('Com’era https://esempio.it nel 2005?', []); expect(r.testo).toMatch(/^La Wayback Machine non ha copie/); expect(f.mock.calls.every((c: any) => /archive\.org/.test(c[0]))).toBe(true);
  });
});
