import { conTurni } from './aiuti/turni';
import { SI } from './aiuti/consenso';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/chat+api';
import { SCULTURA_SPENTA } from '@/lib/scultura-comando';
import { conAllegato, type Allegato } from '@/lib/opere';
import { FORNITORI, MODELLI } from '@/server/modelli';
import { attesta, provenienza } from '@/server/provenienza';

/** Le due funzioni insieme: foto per il motore 3D e risposte rilette e firmate. Da sole erano già provate, qui si prova dove si toccano. */
const FOTO = JSON.parse(readFileSync('tests/dati/foto.json', 'utf8')).pulita, A: Allegato = { id: 'a1', tipo: 'immagine', nome: 'NOME-RISERVATO.jpg', scheda: 'SCHEDA-RISERVATA' };
const TRE_D = conAllegato('Fai il modello 3D di questa foto, alto 12 cm', A), DOMANDA = 'Grazie, e che materiale mi consigli per stamparlo?';
let inviati: { url: string; a: any }[], email: string;
beforeEach(() => {
  inviati = []; email = 'io@x.it'; vi.spyOn(Math, 'random').mockReturnValue(0.01); vi.spyOn(console, 'warn').mockImplementation(() => {});
  const oggi = new Date().toISOString().slice(0, 10);
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', GROQ_API_KEY: 'g', GEMINI_API_KEY: 'g', OPENROUTER_APIKEY: 'g', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'gemini', 'openrouter'].map((f) => `${f}:${oggi}`).join(','), MOTORE_3D: 'acceso', HF_TOKEN_3D: 'k', HF_SPAZIO_3D: 'prova/motore' })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', conTurni(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: '00000000-0000-4000-8000-0000000000aa', email, email_confirmed_at: '2026-01-01' });
    const a = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.endsWith('inizia_chat')) return Response.json({ esito: 'ok', classifica: [], consenso: SI });
    if (url.endsWith('prenota_uso')) return Response.json('ok');
    if (url.endsWith('prenota_modello')) return Response.json(a.p_candidati[0]?.id ?? null);
    if (url.startsWith('http://db')) return Response.json([]);
    inviati.push({ url, a }); return Response.json({ choices: [{ message: { content: 'Per un oggetto da tenere in casa va bene il PLA: è facile da stampare e regge fino a circa 55 gradi.' } }] }, { headers: { 'x-ratelimit-limit-requests': '100' } });
  }));
});
const chat = async (messaggi: any[], o = {}) => (await POST(new Request('http://a', { method: 'POST', body: JSON.stringify({ messaggi, web: true, riservata: false, memoria: false, immagine: FOTO, ...o }), headers: { authorization: 'Bearer t' } }))).json();
const dopo = (m: any[]) => provenienza('s', '00000000-0000-4000-8000-0000000000aa', m).then((s) => [...s.origini].sort().join(''));

describe('foto per il motore 3D e provenienza firmata', () => {
  it('la risposta che protegge la foto ha una prova valida e conserva le origini di prima', async () => {
    const r = await chat([{ ruolo: 'user', testo: TRE_D }]); expect(r.testo).toBe(SCULTURA_SPENTA); expect(inviati).toEqual([]);
    expect(await dopo([{ ruolo: 'user', testo: TRE_D }, { ruolo: 'assistant', testo: r.testo, prova: r.prova }])).toBe('f');
    const memoria = { ruolo: 'assistant', testo: 'x', prova: await attesta('s', '00000000-0000-4000-8000-0000000000aa', { origini: new Set(), catena: (await provenienza('s', '00000000-0000-4000-8000-0000000000aa', [{ ruolo: 'user', testo: 'ciao' }])).catena }, 'x', ['m']) };
    const s = await chat([{ ruolo: 'user', testo: 'ciao' }, memoria, { ruolo: 'user', testo: TRE_D }]); expect(await dopo([{ ruolo: 'user', testo: 'ciao' }, memoria, { ruolo: 'user', testo: TRE_D }, { ruolo: 'assistant', testo: s.testo, prova: s.prova }])).toBe('fm');
  });
  it('dopo la richiesta 3D: niente foto, niente rilettura, niente web, nessun fornitore che usa i dati', async () => {
    const vietati = MODELLI.filter((m) => FORNITORI[m.fornitore].usaDati).map((m) => m.modello); expect(vietati.length).toBeGreaterThan(0);
    for (const chi of ['io@x.it', 'amica@x.it']) for (const o of [{}, { modello: 'gemini-lite' }, { rifai: true, precedente: 'GPT-OSS 20B · Groq' }]) {
      email = chi; const prima = await chat([{ ruolo: 'user', testo: TRE_D }]); inviati = [];
      const r = await chat([{ ruolo: 'user', testo: TRE_D }, { ruolo: 'assistant', testo: prima.testo, prova: prima.prova }, { ruolo: 'user', testo: DOMANDA }], o);
      expect(r.testo).toContain('PLA'); expect(r.giudizio).toBeUndefined(); expect(inviati).toHaveLength(1);
      const t = JSON.stringify(inviati); expect(t).not.toMatch(/base64|RISERVAT/); expect(vietati).not.toContain(inviati[0].a.model); expect(r.prova).toMatch(/^f\./);
    }
  });
  it('una chat normale continua a essere riletta', async () => {
    const r = await chat([{ ruolo: 'user', testo: 'Quale materiale regge meglio il calore fra PLA e PETG, e perché?' }], { immagine: undefined });
    expect(inviati.length).toBeGreaterThan(1); expect(r.prova).toMatch(/^o\./); expect(r.testo).toContain('PLA');
  });
});
