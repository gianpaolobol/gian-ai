import { conTurni } from './aiuti/turni';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/cantiere+api';
import { GET, POST as LEGGI } from '@/app/api/github+api';
import { comandoCantiere, nomePulito } from '@/lib/cantiere';

let chiamate: { url: string; metodo: string; corpo: any }[] = [];
let email = 'io@x.it', stati: Record<string, number> = {}, corse: object[] = [];
const MIA = { full_name: 'gianpaolobol/orto', id: 50, private: false, default_branch: 'main', description: 'Orto · Creata con Gian AI', owner: { login: 'gianpaolobol' } };
let schede: Record<string, object> = {}, vuota = false;
beforeEach(() => {
  chiamate = []; email = 'io@x.it'; stati = {}; corse = [];
  schede = { 'gianpaolobol/orto': MIA, 'gianpaolobol/segreta': { ...MIA, id: 51, private: true }, 'gianpaolobol/altra': { ...MIA, id: 52, description: 'Lavoro serio' }, 'estraneo/orto': { ...MIA, id: 53, owner: { login: 'estraneo' } }, 'gianpaolobol/gian-ai': { ...MIA, id: 54 } };
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', GITHUB_CONNETTORE: 'acceso', GITHUB_TOKEN_REPO: 't', GITHUB_REPO_AMMESSI: '7' })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', conTurni(async (url: string, init: RequestInit = {}) => {
    const metodo = init.method ?? 'GET', via = url.replace('https://api.github.com', '');
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email, email_confirmed_at: '2026-01-01' });
    chiamate.push({ url: via, metodo, corpo: init.body && JSON.parse(String(init.body)) });
    const guasto = Object.entries(stati).find(([k]) => `${metodo} ${via}`.includes(k));
    if (guasto) return Response.json({}, { status: guasto[1] });
    if (metodo === 'POST' && via === '/user/repos') return Response.json({ full_name: `gianpaolobol/${chiamate.at(-1)!.corpo.name}`, html_url: 'https://github.com/x' }, { status: 201 });
    if (via === '/graphql') { const { di, nome } = chiamate.at(-1)!.corpo.variables, s = schede[`${di}/${nome}`] as any; return Response.json({ data: { repository: s ? { databaseId: s.id, isPrivate: s.private, description: s.description, owner: s.owner, defaultBranchRef: vuota ? null : { target: { oid: 'c'.repeat(40) } } } : null } }); }
    if (via.startsWith('/user/repos')) return Response.json(Object.values(schede));
    if (via.endsWith('/dispatches')) return new Response(null, { status: 204 });
    if (via.includes('/runs?')) return Response.json({ workflow_runs: corse });
    if (via.includes('/git/ref/')) return Response.json({ object: { sha: 'c'.repeat(40) } });
    const s = schede[via.replace('/repos/', '')];
    return s ? Response.json(s) : Response.json({}, { status: 404 });
  }));
});
const chiedi = async (corpo: object) => { const r = await POST(new Request('http://app/api/cantiere', { method: 'POST', body: JSON.stringify(corpo), headers: { authorization: 'Bearer t' } })); return { stato: r.status, ...(await r.json()) }; };
const scritture = () => chiamate.filter((c) => c.metodo !== 'GET' && c.url !== '/graphql');

describe('comandi riconosciuti senza AI', () => {
  it('crea', () => {
    for (const [t, nome] of [['Crea una repo chiamata Orto Felice', 'orto-felice'], ['crea una nuova repository privata di nome "Caffè & Co"', 'caffe-co'], ['Gian AI, crea un repository', ''], ['Puoi creare una repo su GitHub chiamata prova1?', 'prova1'], ['apri una repo: orto pubblica', 'orto']])
      expect(comandoCantiere(t)).toEqual({ tipo: 'crea', nome });
  });
  it('crea, detto come viene', () => {
    for (const [t, nome] of [
      ['crea una repo di prova', 'prova'], ['Crea una nuova repo su GitHub', ''], ['Crea repo testgian', 'testgian'], ['Aggiungi una nuova repo', ''], ['Ok, allora crea una nuova repo pubblica e chiamala TestGian.', 'testgian'],
      ['Vorrei che tu creassi, anzi crea una repository che si chiama Test Gian, pubblica', 'test-gian'], ['Mi puoi aprire una nuova repo con nome TestGian?', 'testgian'], ['voglio creare una repo', ''], ['Voglio una nuova repo, nome: TestGian', 'testgian'],
      ['Crea una repo chiamata orto e scrivici una pagina', 'orto'], ['Crea una ripo chiamata prova due', 'prova-due'], ['crea una repo per il mio nuovo sito di ricette', ''], ['Crea una repo privata chiamata diario su GitHub', 'diario'],
    ]) expect(comandoCantiere(t), t).toEqual({ tipo: 'crea', nome });
  });
  it('non scambia altre richieste per una creazione', () => {
    for (const t of ['Apri la repo orto', 'aggiungi la repo orto a questa chat', 'Non creare una repo', 'Come faccio a creare una repo?', 'Ho creato una repo ieri', 'Crea un documento sulla repo orto', 'Crea un file nella repo orto', 'Perché non riesci a creare una repo?', 'crea un report', 'Ok, va bene. Attendo il tasto, non lo vedo.'])
      expect(comandoCantiere(t), t).toBeNull();
  });
  it('pubblica', () => {
    for (const t of ['Pubblica la repo orto', 'pubblica orto su Expo', 'Pubblica il sito orto online', 'pubblica orto con GitHub Actions e con Expo'])
      expect(comandoCantiere(t)).toEqual({ tipo: 'pubblica', nome: 'orto' });
  });
  it('il resto va all’AI', () => {
    for (const t of ['Pubblica un post su Instagram', 'come si crea una repo?', 'Crea una repo chiamata orto e scrivici una pagina con tre sezioni, poi un README.\nGrazie', 'pubblica questa foto online', 'Crea un documento', 'Spiegami cosa pubblica una repo'])
      expect(comandoCantiere(t), t).toBeNull();
  });
  it('nomi', () => { expect(nomePulito('  Città à-la__Carte!  ')).toBe('citta-a-la-carte'); expect(nomePulito('a'.repeat(39) + ' b')).toBe('a'.repeat(39)); });
});

describe('creare', () => {
  it('nasce privata se non si dice altro, con il marchio', async () => {
    expect(await chiedi({ azione: 'crea', nome: 'orto' })).toMatchObject({ stato: 200, nome: 'gianpaolobol/orto' });
    expect(scritture()).toEqual([{ url: '/user/repos', metodo: 'POST', corpo: { name: 'orto', description: 'Creata con Gian AI', private: true, auto_init: true, has_wiki: false } }]);
    await chiedi({ azione: 'crea', nome: 'orto', privata: false }); expect(scritture()[1].corpo.private).toBe(false);
  });
  it('un invitato non può nulla, un nome sbagliato non parte', async () => {
    email = 'amico@x.it'; for (const c of [{ azione: 'crea', nome: 'orto' }, { azione: 'pubblica', repo: 'gianpaolobol/orto' }, { azione: 'stato', segno: 'aaaaaaaa' }]) expect((await chiedi(c)).stato).toBe(403);
    email = 'io@x.it'; for (const nome of ['Orto', '../x', 'a', 'a--b', '-ab', 'x'.repeat(41)]) expect((await chiedi({ azione: 'crea', nome })).stato).toBe(400);
    expect(chiamate).toEqual([]);
  });
  it('dice perché non riesce', async () => {
    stati = { 'POST /user/repos': 422 }; expect((await chiedi({ azione: 'crea', nome: 'orto' })).errore).toMatch(/già una repo/);
    stati = { 'POST /user/repos': 403 }; expect((await chiedi({ azione: 'crea', nome: 'orto' })).errore).toMatch(/Repository creation/);
  });
});

describe('collegamento automatico', () => {
  it('vale solo per le repo del proprietario con il marchio', async () => {
    const r = await (await GET(new Request('http://app', { headers: { authorization: 'Bearer t' } }))).json();
    expect(r.repo).toHaveLength(3);
    for (const [repo, stato] of [['estraneo/orto', 403], ['gianpaolobol/altra', 403]] as const)
      expect((await LEGGI(new Request('http://app', { method: 'POST', body: JSON.stringify({ repo, domanda: 'x' }), headers: { authorization: 'Bearer t' } }))).status).toBe(stato);
  });
});

describe('pubblicare', () => {
  it('chiede al workflow la versione esatta e non tocca la repo', async () => {
    const r = await chiedi({ azione: 'pubblica', repo: 'gianpaolobol/orto' });
    expect(r).toMatchObject({ stato: 200, sito: 'https://orto-gp.expo.app' });
    expect(scritture()).toEqual([{ url: '/repos/gianpaolobol/gian-ai/actions/workflows/pubblica-app.yml/dispatches', metodo: 'POST', corpo: { ref: 'main', inputs: { repo: 'gianpaolobol/orto', commit: 'c'.repeat(40), segno: r.segno } } }]);
  });
  it('rifiuta private, estranee, non collegate e Gian AI', async () => {
    for (const repo of ['gianpaolobol/segreta', 'estraneo/orto', 'gianpaolobol/altra', 'gianpaolobol/gian-ai']) expect((await chiedi({ azione: 'pubblica', repo })).stato, repo).toBeGreaterThanOrEqual(400);
    expect(scritture()).toEqual([]);
  });
  it('una repo vuota, un errore di GitHub o una risposta a metà: non parte nulla', async () => {
    vuota = true; expect((await chiedi({ azione: 'pubblica', repo: 'gianpaolobol/orto' })).errore).toMatch(/vuota/); vuota = false;
    for (const s of [200, 403, 500]) { stati = { 'POST /graphql': s }; expect((await chiedi({ azione: 'pubblica', repo: 'gianpaolobol/orto' })).stato).toBeGreaterThanOrEqual(400); }
    expect(scritture()).toEqual([]);
  });
  it('legge lo stato giusto', async () => {
    corse = [{ display_title: 'Pubblica a/b · 11111111', status: 'completed', conclusion: 'success', html_url: 'u1' }, { display_title: 'Pubblica a/b · 22222222', status: 'completed', conclusion: 'failure', html_url: 'u2' }, { display_title: 'Pubblica a/b · 33333333', status: 'in_progress', html_url: 'u3' }];
    for (const [segno, fase] of [['11111111', 'fatta'], ['22222222', 'fallita'], ['33333333', 'attesa'], ['44444444', 'attesa']]) expect((await chiedi({ azione: 'stato', segno })).fase).toBe(fase);
    expect((await chiedi({ azione: 'stato', segno: '../x' })).stato).toBe(400);
  });
  it('il codice altrui non gira mai dove c’è la chiave', () => {
    const [prima, dopo] = readFileSync('.github/workflows/pubblica-app.yml', 'utf8').split('\n  pubblica:\n');
    expect(prima).not.toMatch(/secrets\./); expect(dopo).toContain('secrets.EXPO_TOKEN');
    expect(dopo).not.toMatch(/checkout|npm (ci|install|run)|sito\.sh/); expect(prima).toContain('permissions: {}');
    // Un valore inserito nel testo di un comando potrebbe eseguire altro: passano solo dall'ambiente.
    for (const m of `${prima}${dopo}`.matchAll(/run: \|\n((?: {10}.*\n)+)/g)) expect(m[1]).not.toContain('${{');
  });
});
