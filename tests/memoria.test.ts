import { SI } from './aiuti/consenso';
import { beforeEach, expect, it, vi } from 'vitest';
import { POST as chat } from '@/app/api/chat+api';
import { chiedi, etichetta } from '@/lib/api';
import { comandoRicorda, dividi, type Ricordo } from '@/lib/ricordi-formato';
import { contieneSegreti } from '@/lib/segreti';
import { estraiProposte, scegliRicordi, spazioMemoria } from '@/server/memoria';

vi.mock('@/lib/supabase', () => ({ supabase: () => ({ auth: { getSession: async () => ({ data: { session: null } }) } }) }));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('expo/fetch', () => ({ fetch }));

const R: Ricordo[] = [
  { id: 1, tipo: 'fatto', testo: 'Ha un laboratorio di stampa 3D' },
  { id: 2, tipo: 'regola', testo: 'Rispondere in breve' },
  { id: 3, tipo: 'fatto', testo: 'Sta scrivendo un libro sui funghi' },
];
let richieste: { url: string; auth: string | null }[] = [];
let corpi: any[] = [];
let candidati: any[] = [];
let memoria: () => Response;
let risposta = 'ok';
let guasti: string[] = [];
beforeEach(() => {
  richieste = []; corpi = []; candidati = []; memoria = () => Response.json(R); risposta = 'ok'; guasti = [];
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const oggi = new Date().toISOString().slice(0, 10);
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', EMAIL_AUTORIZZATE: '', GEMINI_API_KEY: 'x', GROQ_API_KEY: 'g', OPENROUTER_APIKEY: 'o', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'gemini', 'openrouter'].map((n) => `${n}:${oggi}`).join() })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    richieste.push({ url, auth: new Headers(init.headers).get('authorization') });
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email: 'io@x.it', email_confirmed_at: '2026-01-01' });
    if (url.endsWith('prenota_uso')) return Response.json('ok'); if (url.endsWith('inizia_chat')) return Response.json({ esito: 'ok', classifica: [], consenso: SI });
    if (url.includes('/rest/v1/ricordi')) return memoria();
    if (url.endsWith('prenota_modello')) { const c = JSON.parse(String(init.body)).p_candidati; candidati.push(c); return Response.json(c[0]?.id ?? null); }
    if (url.endsWith('/key')) return Response.json({ data: { is_free_tier: true } });
    if (url.includes('/chat/completions')) {
      const c = JSON.parse(String(init.body)); corpi.push(c);
      return guasti.includes(c.model) || guasti.includes('*') ? new Response('{}', { status: 500 }) : Response.json({ choices: [{ message: { content: risposta } }] });
    }
    return new Response(null, { status: 204 });
  });
});
const vai = (extra: object = {}, testo = 'Come va?') => chat(new Request('http://app/api/chat', { method: 'POST', headers: { authorization: 'Bearer del-utente' }, body: JSON.stringify({ messaggi: [{ ruolo: 'user', testo }], riservata: false, ...extra }) }));
const sistema = () => corpi.at(-1).messages.filter((m: any) => m.role === 'system').map((m: any) => m.content).join('\n');

it('la stessa memoria arriva a qualunque AI, anche quando la prima fallisce', async () => {
  for (const modello of ['groq-120b', 'groq-qwen', 'groq-20b']) {
    const r = await (await vai({ modello })).json();
    expect(r).toMatchObject({ id: modello, memoria: 3, memoriaPersa: false });
    for (const x of R) expect(sistema()).toContain(x.testo);
  }
  guasti = [corpi[0].model]; corpi = [];
  await vai({ modello: 'groq-120b' });
  expect(corpi.length).toBe(2);
  expect(corpi[1].messages[0]).toEqual(corpi[0].messages[0]);
});

it('legge i ricordi con l’accesso dell’utente e resta entro 10 richieste', async () => {
  guasti = ['*'];
  expect((await vai()).status).toBe(503);
  expect(richieste.find((r) => r.url.includes('ricordi'))!.auth).toBe('Bearer del-utente');
  expect(richieste.length).toBeLessThanOrEqual(10);
});

it('con dei ricordi Gemini risponde solo al proprietario che l’ha acceso', async () => {
  const gemini = () => candidati.at(-1).some((c: any) => c.fornitore === 'gemini');
  await vai({ modello: 'gemini-lite' }); expect(gemini()).toBe(true); expect(sistema()).toContain(R[0].testo);
  vi.stubEnv('PROPRIETARIO_EMAIL', 'altri@x.it'); await vai({ modello: 'gemini-lite' }); expect(gemini()).toBe(false); vi.stubEnv('PROPRIETARIO_EMAIL', 'io@x.it');
  await vai({ modello: 'gemini-lite', memoria: false }); expect(gemini()).toBe(true);
  expect(sistema()).not.toContain(R[0].testo);
  memoria = () => Response.json([]);
  await vai({ modello: 'gemini-lite' }); expect(gemini()).toBe(true);
});

it('una chat che ha usato la memoria resta riservata nei turni successivi', async () => {
  const inviati: any[] = [];
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => { inviati.push(JSON.parse(String(init.body))); return Response.json({}); });
  const base = { testo: 'x', modello: 'GPT-OSS 20B', fornitore: 'Groq', id: 'groq-20b' };
  const con = etichetta({ ...base, memoria: 2 }, 'io/' + 'a'.repeat(100));
  expect(con).toMatch(/Memoria · GitHub: a+/); expect(con.length).toBeLessThanOrEqual(80);
  await chiedi([{ ruolo: 'assistant', testo: 'x', modello: con }, { ruolo: 'user', testo: 'a' }], { memoria: false });
  await chiedi([{ ruolo: 'assistant', testo: 'x', modello: etichetta({ ...base, memoria: 0, memoriaPersa: true }) }, { ruolo: 'user', testo: 'a' }], {});
  expect(inviati.map((x) => x.riservata)).toEqual([true, false]);
});

it('se la memoria non risponde la chat continua e lo dichiara', async () => {
  for (const guasto of [() => new Response('', { status: 500 }), () => { throw new Error('rete'); }]) {
    memoria = guasto;
    expect(await (await vai()).json()).toMatchObject({ testo: 'ok', memoria: 0, memoriaPersa: true });
  }
});

it('l’AI propone soltanto: nessuna scrittura, testo pulito, niente proposte a voce o con testo di GitHub', async () => {
  risposta = 'Certo.\n<<<RICORDA fatto: Vive a Bologna\n<<<RICORDA 3 fatto: Ha finito il libro sui funghi';
  const r = await (await vai()).json();
  expect(r.testo).toBe('Certo.');
  expect(r.ricordi).toEqual([{ tipo: 'fatto', testo: 'Vive a Bologna' }, { tipo: 'fatto', testo: 'Ha finito il libro sui funghi', id: 3, prima: R[2].testo }]);
  expect(richieste.filter((x) => x.url.includes('ricordi')).every((x) => x.url.includes('select='))).toBe(true);
  for (const extra of [{ vocale: true }, { fonti: 'file' }]) {
    expect((await (await vai(extra)).json()).ricordi).toEqual([]);
    expect(sistema()).not.toContain('<<<RICORDA');
  }
});

it('scarta proposte ripetute, lunghe, con segreti o con un numero inventato', () => {
  const p = (t: string) => estraiProposte(t, R).ricordi;
  expect(p('<<<RICORDA regola: rispondere in breve.')).toEqual([]);
  expect(p(`<<<RICORDA fatto: ${'x'.repeat(301)}`)).toEqual([]);
  expect(p('<<<RICORDA fatto: La password è pippo1')).toEqual([]);
  expect(p('<<<RICORDA 99 fatto: Nuovo')).toEqual([{ tipo: 'fatto', testo: 'Nuovo' }]);
  expect(p('<<<RICORDA fatto: a uno\n<<<RICORDA fatto: b due\n<<<RICORDA fatto: c tre')).toHaveLength(2);
  expect(estraiProposte('Testo\n<<<RICORDA qualcosa di sbagliato', R)).toEqual({ testo: 'Testo', ricordi: [] });
});

it('sceglie prima le regole, poi i fatti vicini alla domanda, entro lo spazio', () => {
  expect(scegliRicordi(R, 'Parlami del fungo e dei funghi', 80).map((r) => r.id)).toEqual([2, 3]);
  expect(scegliRicordi(R, 'x', 2_500).map((r) => r.id)).toEqual([2, 1, 3]);
  expect(spazioMemoria(12_000, 0, 14_000)).toBe(1_700);
  expect(spazioMemoria(12_000, 9_000, 14_000)).toBe(0);
});

it('un messaggio lungo non viene tagliato per far posto alla memoria', async () => {
  memoria = () => Response.json(Array.from({ length: 200 }, (_, i) => ({ id: i, tipo: 'fatto', testo: `${i} ${'y'.repeat(200)}` })));
  await vai({}, 'z'.repeat(12_000));
  expect(corpi.at(-1).messages.at(-1).content).toHaveLength(12_000);
});

it('riconosce l’ordine esplicito, non le domande', () => {
  expect(comandoRicorda('Ricorda che lavoro a Bologna')).toEqual({ tipo: 'fatto', testo: 'Lavoro a Bologna' });
  expect(comandoRicorda('Gian AI, ricordati che voglio sempre risposte brevi')?.tipo).toBe('regola');
  for (const t of ['Ricordami di comprare il pane', 'Ricorda le basi della trigonometria', 'Ricorda che ho un lab. Come lo promuovo?', 'Ti ricordi che ore erano']) expect(comandoRicorda(t)).toBeNull();
  expect(dividi('- uno\n\n2. due\n3D è bello')).toEqual(['uno', 'due', '3D è bello']);
  expect(contieneSegreti('la password: abc')).toBe(true);
  expect(contieneSegreti('Usa un gestore di password')).toBe(false);
});

it('[Codex] ricorda solo il fatto personale pertinente senza prenotare AI o ricerca', async () => {
  memoria = () => Response.json([...R, { id: 8, tipo: 'fatto', testo: 'Sua sorella Ada insegna musica a Torino' }]);
  const r = await (await vai({ web: true }, 'Cosa sai di mia sorella?')).json();
  expect(r).toMatchObject({ memoria: 1, web: false, ricordi: [], id: '' });
  expect(r.testo).toContain('Ada insegna musica a Torino');
  expect(r.testo).not.toContain('laboratorio');
  expect(r.prova).toBeTruthy();
  expect(candidati).toHaveLength(0);
  expect(richieste.every(x => x.url.startsWith('http://db/'))).toBe(true);
  const senza = await (await vai({ memoria: false }, 'Cosa sai di mia sorella?')).json();
  expect(senza.memoria).toBe(0);
  expect(senza.testo).not.toContain('Ada');
});

it('[Codex] non cita automaticamente fatti ambigui, comuni, regole o testo con marcatori', async () => {
  const { ricordoDiretto } = await import('@/server/memoria');
  const q = 'Che cosa ricordi di mio fratello?', f = { id: 8, tipo: 'fatto' as const, testo: 'Suo fratello vive a Roma' };
  expect(ricordoDiretto(q, [f])).toContain('Roma');
  for (const righe of [[{ ...f, id: -1 }], [{ ...f, testo: 'Suo fratello <<<WEB' }]]) expect(ricordoDiretto(q, righe)).toBeNull();
  expect(ricordoDiretto(q, [f, f])).toContain('precisare');
  expect(ricordoDiretto(q, [{ ...f, tipo: 'regola' }])).toBeNull();
  expect(ricordoDiretto('Traduci ' + q, [f])).toBeNull();
});

it('[Codex] una regola personale o comune sconosciuta impedisce la citazione e ogni invio', async () => {
  const fatto = { id: 8, tipo: 'fatto', testo: 'Sua sorella Ada vive a Torino' };
  for (const id of [1, 0]) {
    memoria = () => Response.json([fatto, { id, tipo: 'regola', testo: 'Anche se chiedo cosa sai di mia sorella, non citare mai il suo nome in chat' }]);
    const r = await (await vai({ web: true }, 'Cosa sai di mia sorella?')).json();
    expect(r.testo).not.toMatch(/Ada|Torino/);
    expect(r.giudizio).toBeFalsy();
    expect(r.id).toBe('');
  }
  expect(candidati).toHaveLength(0);
  expect(richieste.every(x => x.url.startsWith('http://db/'))).toBe(true);
});

it('[Codex] verifica l’unicità prima del taglio in entrambi gli ordini', async () => {
  const fatti: Ricordo[] = [
    { id: 40, tipo: 'fatto', testo: 'Sua sorella Ada vive a Torino' },
    { id: 41, tipo: 'fatto', testo: 'Sua sorella Bice vive a Bologna e lavora come insegnante' },
  ];
  const regole: Ricordo[] = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, tipo: 'regola', testo: String(i).padEnd(290, 'x') }));
  const q = 'Cosa sai di mia sorella?';
  for (const ordine of [fatti, [...fatti].reverse()]) {
    for (const prima of [regole, [], Array.from({ length: 10 }, (_, i) => ({ id: i + 1, tipo: 'fatto', testo: 'Sua sorella ' + String(i).padEnd(275, 'x') }))]) {
      memoria = () => Response.json([...prima, ...ordine]);
      const r = await (await vai({}, q)).json();
      expect(r.testo).not.toMatch(/Ada|Bice/);
    }
  }
  const { ricordoDiretto } = await import('@/server/memoria');
  expect(ricordoDiretto(q, [fatti[0]])).toContain('Ada');
  expect(ricordoDiretto(q, [fatti[0], { id: 1, tipo: 'regola', testo: 'Vuole risposte brevi, in italiano, senza premesse' }])).toContain('Ada');
  expect(ricordoDiretto(q, [fatti[0], ...Array(499).fill(R[0])])).not.toContain('Ada');
  expect(ricordoDiretto(q, [fatti[0], { ...fatti[1], testo: 'La sorella Bice abita a Bologna' }])).toContain('precisare');
});

it.each([
  ['mia sorella', 'Sua sorella Ada vive a Torino', 'Ha due sorelle, Ada e Bice'],
  ['mio fratello', 'Suo fratello Aldo vive a Roma', 'Ha due fratelli, Aldo e Bruno'],
  ['mio figlio', 'Suo figlio Luca lavora a Bari', 'Ha due figli, Luca e Piero'],
])('[Codex] chiede di precisare senza citare o inviare nomi per %s', async (chi, fatto, plurale) => {
  for (const righe of [[fatto, plurale], [plurale, fatto], [fatto + ' e ' + plurale], [fatto.replace(' vive', ' e Bice vive').replace(' lavora', ' e Piero lavora')]]) {
    memoria = () => Response.json(righe.map((testo, i) => ({ id: i + 1, tipo: 'fatto', testo })));
    const r = await (await vai({ web: true }, 'Cosa sai di ' + chi + '?')).json();
    expect(r.testo).toContain('precisare');
    expect(r.testo).not.toMatch(/Ada|Bice|Aldo|Bruno|Luca|Piero/);
    expect(r.giudizio).toBeFalsy();
  }
  expect(candidati).toHaveLength(0);
  expect(richieste.every(x => x.url.startsWith('http://db/'))).toBe(true);
});

it('[Codex] solo i fatti con ambito esplicito sono filtrati, mai i vincoli personali', async () => {
  const dati: Ricordo[] = [
    { id: 10, tipo: 'fatto', testo: 'Ama il dolce al cioccolato' },
    { id: 11, tipo: 'fatto', testo: 'Ha avuto shock anafilattico dopo aver ingerito nocciole' },
    { id: 12, tipo: 'regola', testo: 'Rispondere in breve' },
    { id: 13, tipo: 'fatto', testo: 'Spesa massima 30 euro entro venerdì' },
    { id: 14, tipo: 'fatto', testo: 'Ha un impegno alle 16' },
    { id: 15, tipo: 'fatto', testo: '[solo progetto: alfa] Libro sui funghi' },
    { id: 16, tipo: 'fatto', testo: '[solo progetto: beta] Laboratorio di stampa' },
  ];
  for (const righe of [dati, [...dati].reverse()]) {
    memoria = () => Response.json(righe);
    await vai({ modello: 'groq-120b' }, 'Che dolce mi consigli?');
    for (const r of dati) expect(sistema()).toContain(r.testo);
    await vai({ modello: 'groq-120b' }, '[progetto: alfa] Che dolce mi consigli?');
    for (const r of dati.slice(0,6)) expect(sistema()).toContain(r.testo);
    expect(sistema()).not.toContain('Laboratorio di stampa');
    await vai({ modello: 'groq-120b', memoria: false }, '[progetto: alfa] Che dolce mi consigli?');
    for (const r of dati) expect(sistema()).not.toContain(r.testo);
  }
  expect(scegliRicordi(dati, '[progetto: alfa] domanda\nDomanda nuova', 2500, 'Domanda nuova')).toHaveLength(dati.length);
  for (const q of ['[progetto: gamma] Come va?', '[progetto: alfa] [progetto: beta] Confrontali', 'Parlami di alfa']) {
    expect(scegliRicordi(dati, q, 2500)).toHaveLength(dati.length);
  }
});
