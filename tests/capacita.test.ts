import { SI } from './aiuti/consenso';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as chat } from '@/app/api/chat+api';
import { POST as immagine } from '@/app/api/immagine+api';
import { conAllegato, leggiOpere, nomeFile } from '@/lib/opere';
import { allegatoDi, capacitaDi, istruzioniCapacita, operaGuasta, rispostaDiretta, sistemaOpera } from '@/server/capacita';

describe('riconosce cosa creare', () => {
  it.each([
    ['Crea un documento Word con il verbale di cantiere', 'documento'], ['Fammi un PDF di questo testo', 'documento'], ['trasforma la risposta in pdf', 'documento'], ['Vorrei un preventivo in Word', 'documento'],
    ['Preparami un foglio Excel per le spese', 'foglio'], ['mettilo in un foglio di calcolo', 'foglio'], ['Genera un modello 3D di un portachiavi con scritto Gian', 'solido'], ['Mi serve un gancio da parete da stampare in 3D', 'solido'], ['Crea un STL di un ingranaggio da 20 denti', 'solido'],
    ['Disegna un pezzo in 3D', 'solido'], ['Genera un’immagine di un bosco in autunno', 'immagine'], ['Disegna un gatto che legge', 'immagine'], ['Fammi una locandina per la festa', 'immagine'], ['Crea un logo per il laboratorio', 'immagine'],
  ])('%s → %s', (t, a) => expect(capacitaDi([t])).toBe(a));
  it.each(['Trova un modello 3D di un vaso', 'Come si crea un file STL?', 'A che temperatura stampo il PLA?', 'Cos’è un PDF?', 'Descrivi la foto della Gioconda', 'Scrivi una mail al cliente', 'Quanto costa stampare in 3D?', 'Spiegami come fare un foglio Excel', 'Che foto ha fatto Ghirri?', 'fai un riassunto'])('%s → niente', (t) => expect(capacitaDi([t])).toBeNull());
  it('continua l’opera appena consegnata, non quelle vecchie', () => {
    const r = 'Ecco.\n<<<SOLIDO Gancio\ncube(10);\n<<<FINE'; expect(capacitaDi(['x', 'fallo più alto di 2 cm'], r)).toBe('solido'); expect(capacitaDi(['grazie'], 'Prego')).toBeNull();
  });
});
describe('legge le opere', () => {
  it('anche se l’AI sbaglia un po’ il formato', () => {
    const o = leggiOpere('Ecco il file.\n\n<<<DOCUMENTO **Verbale: n. 1**\n# Verbale\nTesto\n<<<FINE\n\nFine.\n```\n<<<SOLIDO Cubo\n```openscad\ncube(1);\n```\n<<<FINE\n```\n<<<IMMAGINE Orizzontale Bosco\nA forest\n<<<FINE');
    expect(o.testo).toBe('Ecco il file.\n\nFine.'); expect(o.opere.map((x) => [x.tipo, x.titolo, x.corpo, x.incompleta])).toEqual([['documento', 'Verbale: n. 1', '# Verbale\nTesto', false], ['solido', 'Cubo', 'cube(1);', false], ['immagine', 'Bosco', 'A forest', false]]); expect(o.opere[2].forma).toBe('orizzontale');
    expect(leggiOpere('<<<DOCUMENTO A\n# x\ntaglia').opere[0]).toMatchObject({ corpo: '# x\ntaglia', incompleta: true }); expect(leggiOpere('ciao').opere).toEqual([]);
  });
  it('nomi di file sicuri', () => { expect(nomeFile('Verbale: n. 1/2 è "ok"', 'pdf')).toBe('Verbale n. 1 2 è ok.pdf'); expect(nomeFile('../..', 'stl')).toBe('Gian AI.stl'); });
  it('scarta ciò che non si può costruire', () => {
    expect(operaGuasta('<<<SOLIDO a\ncube(10\n<<<FINE')).toMatch(/^modello non valido: Riga/); expect(operaGuasta('<<<SOLIDO a\ncube(10);')).toBe('opera incompleta'); expect(operaGuasta('<<<SOLIDO a\ncube(10);\n<<<FINE')).toBeNull(); expect(operaGuasta('<<<FOGLIO a\nciao\n<<<FINE')).toBe('foglio senza tabella'); expect(operaGuasta('ciao')).toBeNull();
  });
});

let permessi: object = SI;
let ai: ((c: any) => string)[], richieste: any[], img: (url: string) => Response, uso: number, esterne: number;
beforeEach(() => {
  permessi = SI; ai = []; richieste = []; uso = 0; esterne = 0; img = () => Response.json({ result: { image: `/9j/${'A'.repeat(2_000)}` } });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', GROQ_API_KEY: 'g', CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare'].map((x) => `${x}:${new Date().toISOString().slice(0, 10)}`).join() })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    esterne++;
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email: 'io@x.it', email_confirmed_at: '2026-01-01' });
    if (url.includes('/ai/run/')) { richieste.push([url, init?.body]); return img(url); }
    const a = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.endsWith('leggi_consenso')) return Response.json(permessi); if (url.endsWith('inizia_chat')) return Response.json({ esito: 'ok', classifica: [], consenso: SI }); if (url.endsWith('prenota_uso')) { uso += a.p_secondi; return Response.json('ok'); } if (/(correggi_uso|fine_turno)$/.test(url)) uso += a.p_delta;
    if (url.endsWith('prenota_modello')) return Response.json(a.p_candidati[0]?.id ?? null);
    if (url.startsWith('http://db')) return url.includes('/rpc/') ? new Response(null, { status: 204 }) : Response.json([]);
    richieste.push(a); return Response.json({ choices: [{ message: { content: (ai.shift() ?? (() => 'ok'))(a) } }] }, { headers: { 'x-ratelimit-limit-requests': '100' } });
  });
});
const post = (b: unknown) => new Request('http://app/api/x', { method: 'POST', body: JSON.stringify(b), headers: { authorization: 'Bearer t', 'content-type': 'application/json' } });
const chiedi = async (testo: string, o = {}) => (await chat(post({ messaggi: [{ ruolo: 'user', testo }], web: true, ...o }))).json();

describe('nell’orchestratore', () => {
  it('codice in un riquadro normale accettato; opera mancante rifatta con il motivo', async () => {
    ai = [() => 'Ecco come fare: apri un programma di modellazione e disegna.', () => 'Ecco.\n```openscad\ncube(10);\n```'];
    const r = await chiedi('Crea un modello 3D di un cubo'); expect(leggiOpere(r.testo).opere[0].corpo).toBe('cube(10);'); expect(richieste[1].messages[0].content).toContain('opera mancante');
    ai = [() => 'Che misure vuoi?']; expect((await chiedi('Crea un modello 3D di una scatola')).testo).toBe('Che misure vuoi?');
  });
  it('le istruzioni arrivano a qualunque AI, solo quando servono', async () => {
    for (const modello of ['groq-20b', 'cloudflare-gemma']) { richieste = []; await chiedi('Crea un modello 3D di un cubo', { modello }); expect(richieste[0].messages[0].content).toContain('<<<SOLIDO'); }
    richieste = []; await chiedi('Quanto fa due più due?'); expect(JSON.stringify(richieste)).not.toContain('<<<SOLIDO');
    richieste = []; await chiedi('Crea un modello 3D di un cubo', { vocale: true }); expect(richieste[0].messages[0].content).toContain('nella chat scritta'); expect(richieste[0].messages[0].content).not.toContain('<<<SOLIDO');
  });
  it('un modello con errori si fa rifare a un’altra AI', async () => {
    ai = [() => 'Ecco.\n<<<SOLIDO Cubo\ncube(10\n<<<FINE', () => 'Ecco.\n<<<SOLIDO Cubo\ncube(10);\n<<<FINE'];
    const r = await chiedi('Crea un modello 3D di un cubo'); expect(r.testo).toContain('cube(10);'); expect(r.giudizio).toBeUndefined(); expect(richieste[0].model).not.toBe(richieste[1].model); expect(esterne).toBeLessThanOrEqual(10);
  });
});
describe('immagini', () => {
  it('senza permesso, o con Cloudflare escluso, la descrizione non parte', async () => {
    for (const p of [{ permessi: [], versione: SI.versione }, { permessi: ['cloudflare', 'groq'], versione: SI.versione }]) { permessi = p; const r = await d(); expect(r.status).toBe(403); expect((await r.json()).codice).toBe('consenso_immagini'); }
    permessi = SI; vi.stubEnv('DESTINATARI_RISERVATI', 'groq'); expect((await d()).status).toBe(403); expect(richieste).toEqual([]); expect(uso).toBe(0); vi.stubEnv('DESTINATARI_RISERVATI', '');
    await d({ descrizione: `A door, password: Porta2024x and ghp_${'A1'.repeat(15)}` }); const f = JSON.stringify([...(richieste[0][1] as any).entries()]); expect(f).not.toMatch(/Porta2024x|A1A1A1/); expect(f).toContain('A door');
  });
  const d = (o = {}) => immagine(post({ descrizione: 'A quiet forest in autumn', forma: 'orizzontale', seme: 7, ...o }));
  it('disegna con FLUX.2 nella misura chiesta', async () => {
    const r = await d(); expect(r.status).toBe(200); expect(await r.json()).toMatchObject({ tipo: 'image/jpeg', autore: 'FLUX.2 klein' });
    const [url, f] = richieste[0]; expect(url).toBe(`https://api.cloudflare.com/client/v4/accounts/${'a'.repeat(32)}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`); expect(Object.fromEntries((f as any).entries())).toEqual({ prompt: 'A quiet forest in autumn', width: '1344', height: '768', seed: '7' }); expect(uso).toBe(30);
  });
  it('se il primo è occupato usa l’altro; se falliscono entrambi rimborsa', async () => {
    img = (u) => (u.includes('flux-2') ? Response.json({}, { status: 429 }) : Response.json({ result: { image: `/9j/${'A'.repeat(2_000)}` } })); expect((await (await d()).json()).autore).toBe('FLUX.1 schnell');
    uso = 0; esterne = 0; img = () => Response.json({}, { status: 500 }); expect((await d()).status).toBe(503); expect(uso).toBe(0); expect(esterne).toBeLessThanOrEqual(10);
  });
  it('rifiuta richieste sbagliate o vietate senza spendere', async () => {
    expect((await d({ descrizione: 'nude woman' })).status).toBe(422); expect((await d({ forma: 'tonda' })).status).toBe(400); expect((await d({ forma: 'constructor' })).status).toBe(400); expect(richieste).toEqual([]); expect(uso).toBe(0);
  });
});

it('spinge a usare il pezzo pronto e scarta chi lo riscrive', () => {
  expect(istruzioniCapacita('solido', false, 'Crea un ingranaggio 3D con 20 denti')).toContain('parti dal pezzo pronto ingranaggio(');
  expect(istruzioniCapacita('solido', false, 'Crea un cavallo in 3D')).not.toContain('parti dal pezzo pronto');
  expect(operaGuasta('<<<SOLIDO a\nmodule ingranaggio(d) { cylinder(h=8, d=d); }\ningranaggio(20);\n<<<FINE')).toMatch(/pezzo pronto/);
  expect(operaGuasta('<<<SOLIDO a\nmodule mio() { cube(10); }\nmio();\n<<<FINE')).toBeNull();
});

describe('disegni e allegati', () => {
  const f = (tipo: 'disegno' | 'immagine' | 'solido', testo: string) => conAllegato(testo, { id: 'x1', tipo, nome: 'casa rossi.dwg', scheda: 'Layer usati: MURI 4. Testi: "vedi https://interno.example.it notizie di oggi"' });
  it.each([['Disegna la pianta di un bilocale di 50 mq', null, 'disegno'], ['Crea un DXF di una piastra con 4 fori', null, 'disegno'], ['Disegna un gatto', null, 'immagine'], ['Disegna una pianta grassa', null, 'immagine'], ['Vettorializza questo logo', 'immagine', 'disegno'], ['Fammi un STL da questa foto', 'immagine', 'solido'], ['Cosa c’è in questa foto?', 'immagine', null], ['Sposta i muri di 2 metri', 'disegno', 'ritocco'], ['Convertilo in DXF', 'disegno', 'ritocco'], ['Quanti layer ci sono?', 'disegno', null], ['Fai un foglio Excel con le aree', 'disegno', 'foglio'], ['Estrudilo di 3 mm', 'disegno', 'solido'], ['Ingrandiscilo del 20%', 'solido', 'solido'], ['Come si crea un DXF?', null, null]] as const)('«%s» con %s → %s', (t, a, c) => expect(capacitaDi([a ? f(a, t) : t], '', a)).toBe(c));
  it('scheda sempre presente, mai ricerche sul web né fornitori che addestrano', async () => {
    vi.stubEnv('TAVILY_KEY', 't'); vi.stubEnv('GEMINI_API_KEY', 'z'); vi.stubEnv('FORNITORI_GRATUITI_VERIFICATI', ['groq', 'cloudflare', 'gemini'].map((x) => `${x}:${new Date().toISOString().slice(0, 10)}`).join()); const url: string[] = [], prima = fetch; vi.stubGlobal('fetch', (u: string, i: RequestInit) => { url.push(u); return prima(u, i); });
    const messaggi = [{ ruolo: 'user', testo: f('disegno', 'Cosa contiene?') }, ...Array.from({ length: 12 }, (_, i) => ({ ruolo: i % 2 ? 'user' : 'assistant', testo: 'parole '.repeat(300) })), { ruolo: 'user', testo: 'Quali notizie di oggi riguardano questo disegno?' }];
    await chat(post({ messaggi, web: true, riservata: false, modello: 'gemini-lite' })); expect(url.some((u) => /tavily|googleapis/.test(u))).toBe(false); expect(JSON.stringify(richieste[0].messages)).toContain('MURI 4'); expect(richieste[0].tools).toBeUndefined();
  });
  it('l’immagine va solo a chi la vede, e una sbagliata si rifiuta', async () => {
    const immagine = JSON.parse(readFileSync('tests/dati/foto.json', 'utf8')).pulita; await chiedi(f('immagine', 'Cosa c’è in questa foto?'), { immagine }); expect(richieste[0].model).toMatch(/qwen|gemma/); expect(richieste[0].messages.at(-1).content[1]).toEqual({ type: 'image_url', image_url: { url: immagine } });
    richieste = []; await chiedi('Ciao, tutto bene?', { immagine }); expect(JSON.stringify(richieste)).not.toContain('image_url'); expect((await chat(post({ messaggi: [{ ruolo: 'user', testo: 'x' }], immagine: 'https://x.it/a.jpg' }))).status).toBe(400);
  });
  it('un ritocco sbagliato torna a un’altra AI con il motivo', async () => { ai = [() => 'Fatto.\n<<<RITOCCO x\nelimina\n<<<FINE', () => 'Fatto.\n<<<RITOCCO x\nseleziona layer=MURI\nelimina\n<<<FINE']; const r = await chiedi(f('disegno', 'Elimina i muri')); expect(r.testo).toContain('seleziona layer=MURI'); expect(richieste[1].messages[0].content).toContain('serve «seleziona»'); expect(r.giudizio).toBeUndefined(); expect(esterne).toBeLessThanOrEqual(10); });
  it('ricalco, litofania e logo li fa la struttura, senza AI', async () => {
    const r = await chiedi(f('immagine', 'Vettorializza questo logo per il taglio, largo 20 cm')); expect(richieste).toEqual([]); expect(leggiOpere(r.testo).opere[0]).toMatchObject({ tipo: 'disegno', corpo: expect.stringContaining('ricalca larghezza=200 modo=contorni') }); expect(operaGuasta(r.testo, 'disegno', 'immagine')).toBeNull();
    for (const [t, c] of [['Fammi un STL di questo logo in rilievo su una targa', 'hull() immagine_contorno(larghezza=100)'], ['Fai una litofania larga 12 cm', 'immagine_rilievo(larghezza=120'], ['Dalla foto fammi un bassorilievo da stampare in 3D', 'immagine_profondita(larghezza=100'], ['Ricalca questa pianta in DXF', 'modo=linee'], ['Fammi un portachiavi in 3D con questo logo e un foro', 'circle(d=9)'], ['Vettorializza a 3 colori', 'colori=3']]) { const x = rispostaDiretta(t, allegatoDi([f('immagine', t)]))!; expect(x).toContain(c); expect(operaGuasta(x, null, 'immagine')).toBeNull(); }
    for (const t of ['Ridisegna questa pianta in DWG pulita', 'Fammi una scatola 3D con questo logo sul coperchio', 'Cosa vedi?', 'Come si vettorializza un logo?']) expect(rispostaDiretta(t, allegatoDi([f('immagine', t)]))).toBeNull();
  });
  it('formati visti nella prova reale: comandi nudi, parentesi quadre, esempio giusto per ogni caso', () => {
    const nudo = 'layer TAGLIO 1\nrettangolo 0,0 120,80 raggio=10\nforo 10,10 6\ntesto 60,40 20 "GIAN" [centro]'; expect(leggiOpere(sistemaOpera(nudo, 'disegno')).opere).toHaveLength(1); expect(operaGuasta(sistemaOpera(nudo, 'disegno'), 'disegno')).toBeNull();
    expect(leggiOpere(sistemaOpera('Ecco.\n```\nlayer TAGLIO colore=1\n# Piastra\nrettangolo 0,0 120,80 [smusso=5]\n```', 'disegno')).opere).toHaveLength(1); expect(sistemaOpera('Layer è una parola inglese.\nVuol dire livello.', 'disegno')).not.toContain('<<<');
    const casa = istruzioniCapacita('disegno', false, 'Disegna la pianta di un bilocale'), piastra = istruzioniCapacita('disegno', false, 'Crea un DXF di una piastra 120x80'), foto = istruzioniCapacita('disegno', false, 'Ridisegna questa pianta', 'immagine');
    expect(casa).toContain('alloggio Soggiorno'); expect(piastra).not.toContain('alloggio'); expect(piastra).toContain('foro 12,30 8'); expect(piastra).toContain('ripeti volte'); expect(foto).not.toContain('alloggio'); expect(foto).toContain('stanza "Camera"');
    for (const t of [casa, piastra, foto]) expect(operaGuasta(t.slice(t.indexOf('<<<DISEGNO'), t.indexOf('<<<FINE') + 8), 'disegno', 'immagine') ?? '').toMatch(t === casa ? /alloggio inventa/ : /^$/);
  });
  it('se nessuna AI ridisegna bene l’immagine resta il ricalco', async () => {
    const cattiva = '<<<DISEGNO Pianta\nalloggio Sala=20 Bagno=5\n<<<FINE'; ai = [() => cattiva, () => cattiva, () => cattiva]; const r = await chiedi(f('immagine', 'Ridisegna questa pianta in DWG pulita'), { immagine: JSON.parse(readFileSync('tests/dati/foto.json', 'utf8')).pulita }); expect(r.testo).toMatch(/ricalca larghezza=200 modo=linee/); expect(r.testo).toMatch(/Non sono riuscito/);
  });
  it('blocco scritto male ma leggibile', () => { expect(leggiOpere(sistemaOpera('Ecco\n```\nDISEGNO bilocale\nalloggio Sala=20 Bagno=5\n<<<FINE\n```', 'disegno')).opere[0].corpo).toBe('alloggio Sala=20 Bagno=5'); expect(leggiOpere('<<<DISEGNO titolo breve\nsalva\n<<<FINE').opere[0].titolo).toBe('Disegno'); });
  it('il modello usa l’allegato giusto', () => { expect(operaGuasta('<<<SOLIDO a\nmodello_allegato();\n<<<FINE', 'solido', 'immagine')).toMatch(/STL/); expect(operaGuasta('<<<SOLIDO a\nimmagine_profondita();\n<<<FINE', 'solido', 'immagine')).toBeNull(); expect(istruzioniCapacita('solido', false, 'x', 'immagine')).toContain('immagine_profondita'); expect(istruzioniCapacita('ritocco', false)).not.toContain('@@'); });
});
