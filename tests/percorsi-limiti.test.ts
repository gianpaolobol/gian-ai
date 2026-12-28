// @vitest-environment node
/** Percorsi ordinari (chat, voce, immagini): dieci richieste in tutto, nessuna domanda a OpenRouter senza un sì valido, secondi al loro posto. */
import { expect, it, vi } from 'vitest';
import { VERSIONE, PERMESSI } from '@/lib/consenso';
import { POST as CHAT } from '@/app/api/chat+api';
import { POST as IMMAGINE } from '@/app/api/immagine+api';
import { POST as TRASCRIVI } from '@/app/api/trascrivi+api';
import { azzeraControlli } from '@/server/costi';
import { Mondo, orologi } from './aiuti/mondo-api';

const V = new Date().toISOString().slice(0, 10), BUONA = 'Ti consiglio di scrivere poche righe cortesi, con un ringraziamento sincero e un saluto.', stato = (n: number) => Response.json({}, { status: n });
const dice = (t: string) => Response.json({ choices: [{ message: { content: t }, finish_reason: 'stop' }] }, { headers: { 'x-ratelimit-limit-requests': '100' } });

it('tremila storie a caso fra chat, voce e immagini', async () => {
  let s = Number(process.env.SEME ?? 777); const dado = (n: number) => { s = (Math.imul(s, 1_103_515_245) + 12_345) >>> 0; return Math.floor((s / 4_294_967_296) * n); }, uno = <T,>(l: readonly T[]) => l[dado(l.length)];
  vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {}); let m = new Mondo('a'.repeat(64)); orologi(() => m);
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', PROPRIETARIO_EMAIL: 'io@x.it', GROQ_API_KEY: 'g', GEMINI_API_KEY: 'm', CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), OPENROUTER_APIKEY: 'o', TAVILY_KEY: 't', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare', 'cloudflare:data', 'openrouter', 'gemini', 'tavily'].map((x) => `${x}:${V}`).join(',') })) vi.stubEnv(k, v);
  const DOMANDE = ['Scrivimi una frase gentile per un collega', 'Quanto fa 12 per 12?', 'Amanita phalloides è velenosa?', 'Cerca sul web il prezzo del burro', 'Che tempo fa oggi a Bologna?', 'Cerca gli studi su Boletus edulis', 'Com’era il sito repubblica.it nel 2005?', 'Fammi un Excel con le spese di casa', 'Crea un modello 3D di un gancio', 'Ho un cane, come lo chiamo?', `Riassumi: ${'parola '.repeat(3_000)}`];
  const guai: string[] = [], quanti: Record<string, number> = {}, massimo: Record<string, number> = {}; let conto: { quando: number; si: boolean } | null = null, inferenze = 0, blocchi = 0, spostati = 0;
  for (let i = 0; i < 3_000; i++) {
    const via = uno(['chat', 'chat', 'chat', 'chat', 'voce', 'immagine']), avanti = spostati; m = new Mondo('a'.repeat(64)); m.spostato = avanti + dado(3) * dado(400_000); spostati = m.spostato; if (!dado(20)) { azzeraControlli(); conto = null; }
    m.permessi = PERMESSI.filter(() => dado(6)); const ricordi = dado(2) ? [{ id: 1, tipo: 'fatto', testo: 'Ha un cane di nome Zorvex' }] : [], ordine: string[] = []; let male = '', addebito = 0, prenotati = 0, persa = false; const giorno = m.db.oggi(), base = 500; m.db.uso.set(`u|${giorno}`, { secondi: base, richieste: 1, ricerche: 0, minuto: -1, delMinuto: 0 });
    const guasto = dado(4) ? 40 : 6, ai = () => uno([() => dice(BUONA), () => dice(BUONA), () => dice('Questa riga si ripete sempre uguale nella risposta.\n'.repeat(8)), () => dice(''), () => dice('<<<WEB prezzo burro'), () => stato(500), () => stato(429), () => stato(401), () => stato(402), () => Response.json({ choices: [{ message: { content: BUONA } }], usage: { cost: 1 } }), () => { throw new Error('rete'); }])();
    vi.stubGlobal('fetch', async (u: string, i: RequestInit = {}) => {
      const nome = u.split('?')[0].split('/').at(-1)!; ordine.push(u.startsWith('http://db') ? nome : u.includes('openrouter') ? `openrouter/${nome}` : /groq|cloudflare|googleapis|tavily/.exec(u)?.[0] ?? 'archivio'); if (!dado(8)) m.passa(dado(9_000));
      if (u.endsWith('/auth/v1/user')) return Response.json({ id: 'u', email: 'io@x.it', email_confirmed_at: 'x' });
      if (u.startsWith('http://db')) {
        if (nome === 'ricordi') return dado(guasto) ? Response.json(ricordi) : stato(500); const a = i.body ? JSON.parse(String(i.body)) : {}; if (!dado(guasto)) { if (/uso$/.test(nome) && nome !== 'prenota_uso') persa = true; return stato(500); }
        if (nome === 'leggi_consenso') return Response.json(m.db.permessi.get('u')); if (nome === 'inizia_chat' || nome === 'prenota_uso') { const e = m.db.prenota_uso(a); prenotati += a.p_secondi; return Response.json(nome === 'prenota_uso' ? e : { esito: e, classifica: [], consenso: m.db.permessi.get('u'), abilita: [] }); }
        if (/^(correggi|restituisci)_uso$/.test(nome)) addebito += a.p_delta; if (nome === 'prenota_modello' && a.p_pause['fornitore:openrouter']) blocchi++;
        return Response.json(m.db[nome]?.(a) ?? null);
      }
      if (u.endsWith('/key')) { const quando = Date.now(), r = uno([() => ['si', Response.json({ data: { is_free_tier: true } })], () => ['si', Response.json({ data: { is_free_tier: true } })], () => ['no', Response.json({ data: { is_free_tier: false } })], () => ['no', stato(500)], () => ['no', Response.json({})]])() as [string, Response]; conto = { quando, si: r[0] === 'si' }; return r[1]; }
      if (u.includes('openrouter')) { inferenze++; if (!conto?.si) male += ' OpenRouter senza un sì valido'; else if (Date.now() - conto.quando > 600_000 + 30_000) male += ' OpenRouter con un sì scaduto'; const r = ai(); if (r.status === 402 || (await r.clone().json()).usage?.cost) conto = null; return r; }
      if (u.includes('/audio/')) return uno([() => Response.json({ text: 'Buongiorno a tutti quanti', duration: 40, segments: [] }, { headers: { 'x-ratelimit-limit-requests': '100' } }), () => stato(500), () => stato(429)])();
      if (u.includes('/run/')) return uno([() => Response.json({ result: { image: 'iVBORw0KGgo'.padEnd(1_200, 'A') }, success: true }), () => stato(500), () => Response.json({ errors: [{ code: 3030 }] }, { status: 400 })])();
      if (u.includes('tavily')) return uno([() => Response.json({ results: [{ title: 'P', url: 'https://esempio.it/p', content: 'Testo della pagina trovata sul web.' }] }), () => stato(500)])(); if (!/groq|cloudflare|googleapis/.test(u)) return stato(500); return ai();
    });
    const h = { authorization: 'Bearer t' }, q = uno(DOMANDE), storia = dado(2) ? [{ ruolo: 'user', testo: 'Ciao' }, { ruolo: 'assistant', testo: 'Ciao, dimmi pure.' }] : [];
    const r = via === 'chat' ? await CHAT(new Request('http://app/api/chat', { method: 'POST', headers: h, body: JSON.stringify({ messaggi: [...storia, { ruolo: 'user', testo: q }], memoria: Boolean(dado(3)), web: Boolean(dado(4)), riservata: Boolean(dado(2)), vocale: !dado(5), rifai: !dado(8), ...(dado(8) ? {} : { fonti: 'file a.ts\nciao' }) }) }))
      : via === 'voce' ? await TRASCRIVI(new Request(`http://app/api/trascrivi?memoria=${dado(2)}`, { method: 'POST', headers: { ...h, 'content-type': 'audio/webm' }, body: new Uint8Array(2_000) })) : await IMMAGINE(new Request('http://app/api/immagine', { method: 'POST', headers: h, body: JSON.stringify({ descrizione: 'un gatto sul tetto', forma: 'quadrata', seme: 1 }) }));
    quanti[`${via} ${r.status}`] = (quanti[`${via} ${r.status}`] ?? 0) + 1; massimo[via] = Math.max(massimo[via] ?? 0, ordine.length); if (ordine.length > 10) male += ` ${ordine.length} richieste`;
    // I conti: ciò che è stato prenotato e corretto è ciò che risulta, sommando i giorni. Con una riuscita la chat costa 30 e la voce la durata.
    const tot = [...m.db.uso.values()].reduce((n: number, x: any) => n + x.secondi, 0); if (tot !== base + prenotati + addebito) male += ` conti ${tot} invece di ${base + prenotati + addebito}`; if (!persa && prenotati && r.status !== 200 && !(via === 'voce' && addebito > 0) && prenotati + addebito !== 0 && m.db.oggi() === giorno) male += ` ${via} ${r.status}: spesi ${prenotati + addebito}`; if (via === 'voce' && r.status === 200 && !persa && prenotati + addebito !== 40) male += ` voce: spesi ${prenotati + addebito}`;
    if (male) guai.push(`${i} ${via} ${r.status}:${male} | ${ordine.join(' ')}`);
  }
  if (process.env.SEME) process.stderr.write(`\nseme ${process.env.SEME}: ${JSON.stringify(quanti)} massimo ${JSON.stringify(massimo)}, domande a OpenRouter ${inferenze}, pause per conto a pagamento ${blocchi}\n`);
  expect(guai.slice(0, 6), `${guai.length} su 3000`).toEqual([]); expect(inferenze).toBeGreaterThan(50); expect(quanti['chat 200']).toBeGreaterThan(300); expect(quanti['voce 200']).toBeGreaterThan(50); expect(quanti['immagine 200'] ?? 0).toBeGreaterThan(50);
}, 120_000);
