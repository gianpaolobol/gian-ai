import { aTappe, conTurni, turni } from './aiuti/turni';
import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/modifica+api';
import { leggiProposta } from '@/lib/modifiche';
import { finestra } from '@/server/github';
import { applica } from '@/server/scrittura';

let chiamate: { url: string; metodo: string; corpo: any }[] = [];
let email = 'io@x.it';
let guasto = '';
const b64 = (t: string) => Buffer.from(t).toString('base64');
beforeEach(() => {
  chiamate = []; email = 'io@x.it'; guasto = ''; turni.n = 0; contate = [];
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', EMAIL_AUTORIZZATE: '', GITHUB_CONNETTORE: 'acceso', GITHUB_TOKEN_REPO: 't', GITHUB_REPO_AMMESSI: '7' })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', conTurni(async (url: string, init: RequestInit = {}) => {
    const metodo = init.method ?? 'GET';
    chiamate.push({ url, metodo, corpo: init.body && JSON.parse(String(init.body)) });
    if (guasto && metodo !== 'GET' && url.includes(guasto)) return Response.json({}, { status: 500 });
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email, email_confirmed_at: '2026-01-01' });
    if (metodo === 'POST' && url.endsWith('/pulls')) return Response.json({ number: 5, html_url: 'https://github.com/io/a/pull/5' }, { status: 201 });
    if (metodo !== 'GET') return Response.json({}, { status: 201 });
    if (url.endsWith('/repos/gianpaolobol/a')) return Response.json({ id: 7, default_branch: 'main', owner: { login: 'gianpaolobol' } });
    if (url.endsWith('/repos/gianpaolobol/altra')) return Response.json({ id: 8, default_branch: 'main', owner: { login: 'gianpaolobol' } });
    if (url.includes('/pulls?')) return Response.json([]);
    if (url.includes('/commits?')) return Response.json([{ sha: 'abc' }]);
    if (url.includes('/git/ref/')) return Response.json({ object: { sha: 'abc' } });
    if (url.includes('/contents/nuovo.md')) return Response.json({}, { status: 404 });
    if (url.includes('/contents/')) return Response.json({ sha: 'f1', encoding: 'base64', content: b64('uno\nperché\ntre\ntre\n') });
    return Response.json({}, { status: 404 });
  }));
});
let contate: number[] = [];
const manda = (corpo: object) => POST(new Request('http://app/api/modifica', { method: 'POST', body: JSON.stringify(corpo), headers: { authorization: 'Bearer t' } }));
/** Come l'app: controlla e poi scrive. */
let proposta = 0;
const invia = (modifiche: unknown, repo = 'gianpaolobol/a') => aTappe(manda, { repo, titolo: 'Prova', modifiche, approvazione: ++proposta }, () => chiamate.length, (n) => contate.push(n));
const scritture = () => chiamate.filter((c) => c.metodo !== 'GET');
const m = (file: string, cerca = 'perché', sostituisci = 'però') => ({ file, cerca, sostituisci });

it('apre una PR da un ramo nuovo, mai su main, entro 10 richieste', async () => {
  const r = await invia([m('a.txt'), m('b.txt')]);
  expect(await r.json()).toEqual({ numero: 5, url: 'https://github.com/io/a/pull/5' });
  expect(contate).toEqual([10, 10]);
  const put = scritture().filter((c) => c.metodo === 'PUT');
  expect(put).toHaveLength(2);
  expect(chiamate.filter(c => /git\/|contents\/|pulls|commits/.test(c.url)).every(c => c.url.includes('/repositories/7/'))).toBe(true);
  expect(put.every((c) => c.corpo.branch.startsWith('gian-ai/'))).toBe(true);
  expect(Buffer.from(put[0].corpo.content, 'base64').toString()).toBe('uno\nperò\ntre\ntre\n');
  expect(scritture().at(-1)!.corpo.base).toBe('main');
  expect(chiamate.some((c) => c.url.includes('/merge') || c.metodo === 'DELETE')).toBe(false);
});

it('crea un file nuovo ma non ne sovrascrive uno esistente', async () => {
  expect((await invia([m('nuovo.md', '', '# Ciao')])).status).toBe(200);
  chiamate = [];
  expect((await invia([m('a.txt', '', 'tutto nuovo')])).status).toBe(422);
  expect(scritture()).toHaveLength(0);
});

it('rifiuta senza scrivere nulla', async () => {
  const casi: [unknown, number][] = [
    [[m('a.txt', 'assente')], 422], [[m('a.txt', 'tre')], 422], [[m('a.txt', 'uno', 'uno')], 422],
    [[m('.env')], 403], [[m('.github/workflows/x.yml')], 403], [[m('LINEE_GUIDA.md')], 403],
    [[m('../a')], 400], [[m('/a')], 400], [[m('a'), m('b'), m('c')], 422], [[], 400], ['x', 400],
    [[m('a.txt', 'uno', '[segreto nascosto]')], 422],
  ];
  for (const [c, stato] of casi) expect((await invia(c)).status, JSON.stringify(c)).toBe(stato);
  expect((await invia([m('a.txt')], 'io/../x')).status).toBe(400);
  expect((await invia([m('a.txt')], 'gianpaolobol/altra')).status).toBe(403);
  email = 'altro@x.it';
  expect((await invia([m('a.txt')])).status).toBe(403);
  expect(scritture()).toHaveLength(0);
});

it('se GitHub si ferma a metà lo dice e nomina il ramo rimasto', async () => {
  guasto = '/pulls';
  const r = await invia([m('a.txt')]);
  expect(r.status).toBe(502);
  expect((await r.json()).errore).toMatch(/principale è intatto.*gian-ai\//);
});

it('legge la proposta, anche dentro un blocco di codice, e riconosce quella troncata', () => {
  const b = '<<<MODIFICA src/a.ts\n<<<CERCA\n  uno\n<<<SOSTITUISCI\n  due\n<<<FINE';
  expect(leggiProposta(`Cambio.\n\n${b}\n`)).toEqual({ testo: 'Cambio.', modifiche: [{ file: 'src/a.ts', cerca: '  uno', sostituisci: '  due' }], incompleta: false });
  expect(leggiProposta(`\`\`\`\n${b}\n\`\`\``)).toMatchObject({ testo: '', incompleta: false });
  expect(leggiProposta(`${b}\n${b}`).modifiche).toHaveLength(2);
  expect(leggiProposta('Ecco\n<<<MODIFICA a\n<<<CERCA\nx')).toEqual({ testo: 'Ecco', modifiche: [], incompleta: true });
  expect(leggiProposta('normale').modifiche).toEqual([]);
});

it('mantiene i fine riga di Windows e trova la parte giusta dei file lunghi', () => {
  expect(applica('a\r\nb\r\nc', [{ file: 'x', cerca: 'a\nb', sostituisci: 'a\nz' }])).toBe('a\r\nz\r\nc');
  const lungo = `${'riga\n'.repeat(2_000)}funzione login\n${'riga\n'.repeat(2_000)}`;
  const f = finestra(lungo, 1_000, ['login']);
  expect(f.testo).toContain('login'); expect(f.testo.length).toBeLessThanOrEqual(1_000); expect(lungo).toContain(f.testo);
});
