import { conTurni } from './aiuti/turni';
import { SI } from './aiuti/consenso';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as chat } from '@/app/api/chat+api';
import { GET as classifica } from '@/app/api/classifica+api';
import { POST as giudica } from '@/app/api/giudica+api';
import { GIUDICE, contrassegna } from '@/server/apprendimento';
import { ESAME } from '@/server/esame';
import { MODELLI } from '@/server/modelli';

let consenso: object = SI, esiti: any[], usate: Set<string>, giudizi: any[], giudice: () => Response, chi: string, senza0005: boolean, risposte: string[], chiamate: string[], esterne: number;
const D = 'Spiegami come funziona un motore passo-passo', R = 'Muove il rotore di un angolo fisso a ogni impulso elettrico.';
beforeEach(() => {
  consenso = SI; esiti = []; usate = new Set(); giudizi = []; chi = 'io@x.it'; senza0005 = false; risposte = []; chiamate = []; esterne = 0;
  giudice = () => Response.json({ choices: [{ message: { content: '{"voto": 9, "argomento": "tecnica"}' } }] });
  vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(Math, 'random').mockReturnValue(0.05);
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', GROQ_API_KEY: 'g', FORNITORI_GRATUITI_VERIFICATI: `groq:${new Date().toISOString().slice(0, 10)}` })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', conTurni(async (url: string, init?: RequestInit) => {
    esterne++;
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email: chi, email_confirmed_at: '2026-01-01' });
    const a = init?.body ? JSON.parse(String(init.body)) : {};
    if (senza0005 && /inizia_chat|registra_esiti|prenota_giudizio/.test(url)) return Response.json({}, { status: 404 });
    if (url.endsWith('inizia_chat')) { esiti.push(...a.p_esiti); return Response.json({ esito: 'ok', classifica: [], consenso: SI }); }
    if (url.endsWith('leggi_consenso')) return Response.json(consenso); if (url.endsWith('prenota_uso')) return Response.json('ok');
    if (url.endsWith('registra_esiti')) { esiti.push(...a.p_esiti); return new Response(null, { status: 204 }); }
    if (url.endsWith('leggi_classifica')) return Response.json([{ argomento: 'codice', ia: 'GPT-OSS 20B', peso: 30, somma: 29, volte: 31 }, { argomento: '*', ia: 'GPT-OSS 20B', peso: 30, somma: 29, volte: 31 }]);
    if (url.endsWith('prenota_giudizio')) { const gia = usate.has(a.p_impronta); usate.add(a.p_impronta); return Response.json(gia ? null : a.p_candidati[0].id); }
    if (url.endsWith('prenota_modello')) return Response.json(a.p_candidati[0]?.id ?? null);
    if (url.startsWith('http://db')) return Response.json([]);
    const h = { headers: { 'x-ratelimit-limit-requests': '100' } };
    if (a.messages[0].content.startsWith('Valuti')) { giudizi.push(a); const r = giudice(); return new Response(r.body, { status: r.status, ...h }); }
    chiamate.push(a.model); return Response.json({ choices: [{ message: { content: risposte.shift() ?? R } }] }, h);
  }));
});
const req = (b?: unknown) => new Request('http://app/api/x', { method: b ? 'POST' : 'GET', body: b ? JSON.stringify(b) : undefined, headers: { authorization: 'Bearer t', 'content-type': 'application/json' } });
const chiedi = async (o = {}) => (await chat(req({ messaggi: [{ ruolo: 'user', testo: D }], web: true, riservata: false, modello: 'groq-20b', ...o }))).json();
const segno = (ia = 'GPT-OSS 20B', risposta = R) => contrassegna('s', { utente: '00000000-0000-4000-8000-0000000000aa', chiuso: false, ia, argomento: 'cultura', domanda: D, risposta });
const valuta = async (giudizio: unknown, risposta = R) => (await giudica(req({ giudizio, domanda: D, risposta }))).json();

describe('giudizio', () => {
  it('se nella domanda o nella risposta c’è una chiave non si giudica: il giudice vedrebbe un altro testo', async () => {
    const K = `ghp_${'A1'.repeat(15)}`, con = async (testo: string, risposta = R) => { risposte = [risposta]; giudizi = []; const r = await chiedi({ messaggi: [{ ruolo: 'user', testo }] }); expect(JSON.stringify(giudizi)).not.toContain(K); return r.giudizio; };
    expect(await con(D)).toBeTruthy(); expect(await con(`${D} La chiave è ${K}`)).toBeUndefined(); expect(await con(D, `${R} ${K}`)).toBeUndefined();
  });
  it('il permesso si ricontrolla quando si invia: contenuto chiuso, altra persona o regola cambiata non arrivano al giudice', async () => {
    const x = { utente: '00000000-0000-4000-8000-0000000000aa', ia: 'GPT-OSS 20B', argomento: 'cultura' as const, domanda: D, risposta: R };
    for (const [nome, k] of Object.entries({ chiuso: await contrassegna('s', { ...x, chiuso: true }), nonDetto: await contrassegna('s', x), presso: await contrassegna('s', { ...x, chiuso: true, presso: 'groq' }), altri: await contrassegna('s', { ...x, utente: 'altro', chiuso: false }) })) expect(await valuta(k), nome).toEqual({ ok: false });
    expect(giudizi).toEqual([]);
    const aperto = await contrassegna('s', { ...x, chiuso: true, presso: 'groq' }); vi.stubEnv('RILETTURA_RISERVATA', 'stesso-fornitore');
    // Permesso tolto dopo la risposta: il giudizio non parte più.
    for (const c of [{ ...SI, permessi: [] }, { ...SI, permessi: ['cloudflare'] }]) { consenso = c; expect(await valuta(aperto)).toEqual({ ok: false }); } consenso = SI; expect(giudizi).toEqual([]);
    expect(await valuta(aperto)).toEqual({ ok: true }); vi.stubEnv('RILETTURA_RISERVATA', '');
  });
  it('dalla risposta al voto registrato, una volta sola, con l’argomento letto dal giudice', async () => {
    const r = await chiedi(); expect(r.giudizio).toBeTruthy();
    esterne = 0; expect(await valuta(r.giudizio)).toEqual({ ok: true }); expect(esterne).toBeLessThanOrEqual(5);
    expect(esiti).toEqual([{ argomento: 'tecnica', ia: 'GPT-OSS 20B', voto: 0.9, peso: 1 }]);
    expect(await valuta(r.giudizio)).toEqual({ ok: false }); expect(giudizi).toHaveLength(1);
    expect(JSON.stringify(giudizi)).not.toContain('GPT-OSS');
  });
  it('un contrassegno falso, con testo cambiato o del giudice stesso non vale', async () => {
    expect(await valuta('a.b')).toEqual({ ok: false }); expect(await valuta(await segno(), 'altro testo')).toEqual({ ok: false });
    expect(await valuta(await segno(GIUDICE))).toEqual({ ok: false }); expect(giudizi).toHaveLength(0);
  });
  it('se il giudice sbaglia o è occupato non si registra nulla', async () => {
    giudice = () => Response.json({ choices: [{ message: { content: 'ottima!' } }] }); expect(await valuta(await segno())).toEqual({ ok: false });
    giudice = () => Response.json({}, { status: 429 }); expect(await valuta(await segno())).toEqual({ ok: false }); expect(esiti).toEqual([]);
  });
  it('voce, GitHub e risposte del giudice non si valutano', async () => {
    expect((await chiedi({ vocale: true })).giudizio).toBeUndefined(); expect((await chiedi({ web: false })).giudizio).toBeUndefined(); expect((await chiedi({ fonti: 'x' })).giudizio).toBeUndefined();
    expect((await chiedi({ modello: MODELLI.find((m) => m.etichetta === GIUDICE)!.id })).giudizio).toBeUndefined();
  });
});
describe('chat che impara', () => {
  it('una risposta difettosa si scarta, si riprova con un’altra AI e si registra', async () => {
    risposte = ['<|channel|>uhm', R]; const r = await chiedi();
    expect(r.testo).toBe(R); expect(r.modello).not.toBe('GPT-OSS 20B'); expect(esiti).toMatchObject([{ ia: 'GPT-OSS 20B', voto: 0, peso: 1 }]);
  });
  it('se tutte ripetono, meglio una risposta imperfetta di nessuna', async () => {
    const brutta = 'Questa è sempre la stessa frase ripetuta. '.repeat(9).trim(); risposte = Array(9).fill(brutta);
    expect((await chiedi()).testo).toBe(brutta);
  });
  it('nessuna richiesta supera le 10 esterne, nemmeno con soli difetti', async () => {
    risposte = Array(9).fill('<think>uhm</think><|x|>'); await chiedi(); expect(esterne).toBeLessThanOrEqual(10);
  });
  it('rifare con un’altra AI pesa contro la prima; con la stessa no', async () => {
    await chiedi({ rifai: true, precedente: 'GPT-OSS 120B · Groq · Memoria' }); expect(esiti).toMatchObject([{ ia: 'GPT-OSS 120B', voto: 0.2, peso: 1.5 }]);
    esiti = []; await chiedi({ rifai: true, precedente: 'GPT-OSS 20B · Groq' }); await chiedi({ rifai: true, precedente: 'inventata' }); await chiedi({ precedente: 'GPT-OSS 120B · Groq' }); expect(esiti).toEqual([]);
  });
  // Cambiata con API40I-7: `inizia_chat` apre anche il turno. Se non c'è, la chat non comincia.
  it('se `inizia_chat` non c’è la chat non comincia', async () => {
    senza0005 = true; const r = await chiedi(); expect(r.codice).toBe('contatori'); expect(chiamate).toEqual([]); expect(esterne).toBeLessThanOrEqual(10);
  });
});
describe('classifica', () => {
  it('solo per il proprietario, dalla migliore', async () => {
    const d = await (await classifica(req())).json(); expect(d.valutate).toBe(31); expect(d.argomenti.find((a: any) => a.nome === 'Codice').ai[0].nome).toBe('GPT-OSS 20B');
    chi = 'altro@x.it'; expect((await classifica(req())).status).toBe(403);
  });
  it('l’esame cita solo AI in elenco e resta una prova di partenza', () => {
    for (const p of ESAME) { expect(MODELLI.some((m) => m.etichetta === p.ia)).toBe(true); expect(p.somma).toBeLessThanOrEqual(p.peso); }
  });
});
