import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INDIRIZZO, delicata, dimenticaLocale, leggiScelta, modelloLocale, ricordiUtili, rispondiLocale, salvaScelta } from '@/lib/locale';

let inviate: { url: string; init: any; corpo: any }[], modelli: any, risposte: string[], disco: Map<string, string>;
beforeEach(() => {
  inviate = []; modelli = { data: [{ id: 'q', status: { value: 'loaded' }, meta: { label: 'Qwen4 Compact' } }] }; risposte = ['Ciao.']; disco = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => disco.get(k) ?? null, setItem: (k: string, v: string) => { disco.set(k, v); }, removeItem: (k: string) => { disco.delete(k); } });
  vi.stubGlobal('fetch', async (url: string, init: any) => {
    inviate.push({ url, init, corpo: init.body ? JSON.parse(init.body) : null });
    return url.endsWith('/models') ? Response.json(modelli) : Response.json({ choices: [{ message: { content: risposte.length > 1 ? risposte.shift() : risposte[0] }, finish_reason: 'stop' }] });
  });
});
afterEach(() => { vi.unstubAllGlobals(); });
const u = (testo: string) => ({ ruolo: 'user' as const, testo }), a = (testo: string) => ({ ruolo: 'assistant' as const, testo });
const R = [{ id: 1, tipo: 'fatto' as const, testo: 'Ha un cane di nome Argo' }, { id: 2, tipo: 'regola' as const, testo: 'Vuole risposte brevi' }];

describe('AI di questo computer', () => {
  it('nasce spenta, e uscendo si dimentica anche la chiave', () => {
    expect(leggiScelta()).toEqual({ accesa: false, chiave: '' });
    salvaScelta({ accesa: true, chiave: ' segreta ' }); expect(leggiScelta()).toEqual({ accesa: true, chiave: 'segreta' });
    dimenticaLocale(); expect(leggiScelta().accesa).toBe(false); expect(disco.size).toBe(0);
    disco.set('gian-ai-locale', '{rotto'); expect(leggiScelta().accesa).toBe(false);
  });
  it('parla solo con questo computer, senza seguire rinvii né mandare cookie', async () => {
    const r = await rispondiLocale([u('ciao')], R, 'segreta'); expect(r).toEqual({ testo: 'Ciao.', modello: 'Qwen4 Compact' });
    expect(new URL(INDIRIZZO).hostname).toBe('127.0.0.1');
    for (const x of inviate) { expect(x.url.startsWith(`${INDIRIZZO}/`)).toBe(true); expect(x.init).toMatchObject({ redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' }); expect(x.init.headers.authorization).toBe('Bearer segreta'); }
  });
  it('se Strata è chiusa, senza modello o rifiuta la chiave lo dice, e nessun altro riceve la domanda', async () => {
    vi.stubGlobal('fetch', async (url: string) => { inviate.push({ url, init: {}, corpo: null }); throw new TypeError('rifiutata'); });
    await expect(rispondiLocale([u('ciao')], [], '')).rejects.toThrow('non è andata a nessun’altra AI'); expect(inviate).toHaveLength(1);
    vi.stubGlobal('fetch', async () => Response.json({ data: [] })); await expect(modelloLocale('')).rejects.toThrow('modello caricato');
    vi.stubGlobal('fetch', async () => Response.json({ data: [{ id: 'q', status: { value: 'loading' } }] })); await expect(modelloLocale('')).rejects.toThrow('modello caricato');
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 })); await expect(modelloLocale('x')).rejects.toThrow('rifiuta la chiave'); await expect(modelloLocale('')).rejects.toThrow('solo con una chiave');
  });
  it('i ricordi restano pochi: regole prima, poi quelli vicini alla domanda', () => {
    const tanti = [...Array.from({ length: 200 }, (_, i) => ({ id: i + 10, tipo: 'fatto' as const, testo: `Appunto numero ${i} senza legami con altro` })), ...R], scelti = ricordiUtili(tanti, 'Come si chiama il mio cane?');
    expect(scelti[0].id).toBe(2); expect(scelti[1].id).toBe(1); expect(scelti.map((r) => r.testo).join('\n- ').length).toBeLessThanOrEqual(2_500);
  });
  it('una chat lunga si accorcia partendo da una domanda, e l’ultima c’è sempre', async () => {
    await rispondiLocale([u('A'.repeat(9_000)), a('B'.repeat(5_000)), u('C'), a('D'), u('ultima')], [], '');
    const m = inviate.at(-1)!.corpo.messages.slice(1); expect(m[0]).toEqual({ role: 'user', content: 'C' }); expect(m.at(-1).content).toBe('ultima');
  });
  it('parole di altri alfabeti: rifà una volta sola, ma non se si parla di quelle lingue', async () => {
    risposte = ['È domenica:药房 chiuse', 'È domenica: farmacie chiuse']; expect((await rispondiLocale([u('sono aperti i negozi?')], [], '')).testo).toBe('È domenica: farmacie chiuse'); expect(inviate).toHaveLength(3);
    inviate = []; risposte = ['谢谢']; expect((await rispondiLocale([u('Come si dice grazie in cinese?')], [], '')).testo).toBe('谢谢'); expect(inviate).toHaveLength(2);
  });
  it('le domande su cui ha sbagliato non ci arrivano; quelle comuni sì', () => {
    for (const t of ['Dopo quante ore compaiono i sintomi della sindrome falloidea?', 'Qual è la distanza minima fra costruzioni secondo il codice civile?', 'mio figlio di 3 anni ha 39 di febbre, che faccio?', 'Posso prendere la tachipirina con il vino?', 'Questo fungo si può mangiare?', 'Quanto preavviso devo dare per lasciare la casa in affitto?', 'mio figlio di 3 anni ha 39, che faccio?']) expect.soft(delicata([t]), t).toBe(true);
    for (const t of ['Come si chiama il mio cane?', 'Cosa sai di mia sorella?', 'Scrivi una mail a un cliente: la bici è pronta, può ritirarla da domani', 'Conviene di più il PLA o il PETG per un gancio?', 'Riscrivi in modo più cordiale: domani non riesco a venire', 'Cosa posso cucinare stasera in venti minuti?', 'Quanto fa il 22% di 350?', 'Mia sorella ha 39 anni, che regalo le faccio?', 'Ho 40 euro, cosa compro?']) expect.soft(delicata([t]), t).toBe(false);
    expect(delicata(['Questo fungo si può mangiare?', 'E se è già cotto?'])).toBe(true); expect(delicata(['Questo fungo si può mangiare?', 'Scrivi una mail a un cliente: la bici è pronta'])).toBe(false);
  });
});
