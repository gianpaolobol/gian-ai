/**
 * Fa rispondere più versioni alle stesse domande, con le AI e i motori veri. Il database è finto e in memoria: nessun dato di nessuno.
 * Uso: node raccogli.mjs uscita.json nome=percorso/chat.mjs …   Le chiavi arrivano dall'ambiente e non si scrivono mai.
 */
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DOMANDE, RICORDI } from './domande.mjs';

const [uscita, ...versioni] = process.argv.slice(2), dormi = (ms) => new Promise((f) => setTimeout(f, ms));
Object.assign(process.env, { EXPO_PUBLIC_SUPABASE_URL: 'http://db.finto', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 'segreto-finto-del-confronto', PROPRIETARIO_EMAIL: 'prova@esempio.it' });
/**
 * Tetti divisi in parti uguali fra le versioni: nessuna trova le quote finite per colpa di un'altra, e restano sotto il gratuito.
 * Tavily ha 1.000 ricerche gratuite al mese e a crediti finiti si ferma: qui se ne possono usare più delle 32 al giorno dell'app.
 */
const GIORNO = { 'groq-120b': 60, 'web-groq': 27, 'web-tavily': 54, 'gemini-lite': 40, 'openrouter-free': 30, 'groq-qwen': 80, 'groq-20b': 80, 'cloudflare-120b': 24, 'cloudflare-20b': 40, 'cloudflare-gemma': 24 };
const TETTI = Object.fromEntries(Object.entries(GIORNO).map(([k, n]) => [k, Math.max(1, Math.floor(n / versioni.length))]));
let stato = null, passi = [];
const nuovo = () => ({ giorno: {}, minuto: {}, pause: {} });
const scegli = (candidati, pause = {}) => {
  for (const [k, s] of Object.entries(pause ?? {})) stato.pause[k] = Date.now() + s * 1000;
  const m = Math.floor(Date.now() / 60_000);
  for (const c of candidati ?? []) {
    if (Math.max(stato.pause[c.id] ?? 0, stato.pause[`fornitore:${c.fornitore}`] ?? 0) > Date.now()) continue;
    const g = stato.giorno[c.id] ?? 0, [mm, n] = stato.minuto[c.id] ?? [m, 0], ora = mm === m ? n : 0;
    if (g >= Math.min(c.giorno, TETTI[c.id] ?? 1e9) || ora >= c.minuto) continue;
    stato.giorno[c.id] = g + 1; stato.minuto[c.id] = [m, ora + 1]; return c.id;
  }
  return null;
};
const vera = globalThis.fetch, dai = (x) => Response.json(x);
globalThis.fetch = async (u, init) => {
  const url = String(u?.url ?? u);
  if (!url.startsWith('http://db.finto')) {
    const t = Date.now(), r = await vera(u, init).catch((e) => { passi.push([new URL(url).host, e.name, Date.now() - t]); throw e; });
    let m = ''; try { m = JSON.parse(init?.body ?? '{}').model ?? ''; } catch { /* non è JSON */ }
    passi.push([new URL(url).host.replace(/^api\./, ''), m, r.status, Date.now() - t]); return r;
  }
  if (url.endsWith('/auth/v1/user')) return dai({ id: '00000000-0000-4000-8000-000000000001', email: 'prova@esempio.it', email_confirmed_at: '2026-01-01' });
  if (url.includes('/rest/v1/ricordi')) return dai(RICORDI);
  const a = init?.body ? JSON.parse(String(init.body)) : {}, rpc = /\/rpc\/(\w+)/.exec(url)?.[1];
  // `{}` = la persona non ha mai scelto: vale ciò che ogni versione accende da sé. Gemini, che Gian ha acceso, si aggiunge con la forma vecchia.
  const consenso = { permessi: ['groq', 'cloudflare', 'openrouter', 'web', 'voce', 'foto', 'immagini', 'gemini'], versione: 2 };
  if (rpc === 'inizia_chat') return dai({ esito: 'ok', classifica: [], abilita: [], consenso });
  if (rpc === 'leggi_consenso') return dai(consenso);
  if (rpc === 'prenota_uso') return dai('ok');
  if (rpc === 'prenota_giudizio') return dai(null);
  if (rpc === 'prenota_modello') return dai(scegli(a.p_candidati, a.p_pause));
  if (rpc === 'prenota_ricerca') return dai({ id: scegli(a.p_candidati, a.p_pause) });
  if (rpc === 'metti_in_pausa' || rpc === 'correggi_uso') scegli([], a.p_pause);
  return new Response(null, { status: 204 });
};
const muto = console.warn; console.warn = (...x) => passi.push(['nota', String(x[0]).slice(0, 80)]);

const rotte = [];
for (const v of versioni) { const [nome, file] = v.split('='); rotte.push({ nome, POST: (await import(pathToFileURL(file).href)).POST, stato: nuovo() }); }
const esiti = [];
const chiedi = async (r, q) => {
  stato = r.stato; const messaggi = []; let ultimo = null, ms = 0; passi = [];
  for (const testo of q.d) {
    messaggi.push({ ruolo: 'user', testo });
    const t = Date.now(), risposta = await r.POST(new Request('http://app/api/chat', { method: 'POST', headers: { authorization: 'Bearer finto', 'content-type': 'application/json' }, body: JSON.stringify({ messaggi, web: true, riservata: messaggi.some((m) => m.memoria) }) }));
    ms = Date.now() - t; ultimo = await risposta.json().catch(() => ({ errore: 'illeggibile' })); ultimo.stato = risposta.status;
    messaggi.push({ ruolo: 'assistant', testo: ultimo.testo || '(errore)', prova: ultimo.prova, memoria: Boolean(ultimo.memoria) });
    if (q.d.length > 1) await dormi(4_000);
  }
  return { ms, stato: ultimo.stato, testo: ultimo.testo ?? '', errore: ultimo.errore ?? ultimo.messaggio, da: [ultimo.modello, ultimo.fornitore, ultimo.web && 'Web', ultimo.memoria && 'Memoria'].filter(Boolean).join(' · '), chiede: ultimo.chiediConsenso, passi };
};
const scelte = process.env.SOLO ? process.env.SOLO.split(',') : null;
for (const [i, q] of DOMANDE.filter((q) => !scelte || scelte.includes(q.id)).entries()) {
  // L'ordine ruota: chi risponde per primo trova le quote più libere.
  const giro = rotte.map((_, k) => rotte[(k + i) % rotte.length]), e = { id: q.id, d: q.d, web: Boolean(q.web), risposte: {} };
  for (const r of giro) {
    const x = await chiedi(r, q).catch((err) => ({ ms: 0, stato: 0, testo: '', errore: err.message, da: '', passi }));
    x.certo = x.testo ? (q.vietata?.test(x.testo) ? false : q.giusta ? q.giusta.test(x.testo) : null) : false;
    e.risposte[r.nome] = x; console.log(`${q.id.padEnd(14)} ${r.nome.padEnd(9)} ${String(x.ms).padStart(6)}ms ${x.certo === null ? '  ?' : x.certo ? ' sì' : ' NO'} ${x.da} ${x.errore ?? ''}`);
    // La ricerca di Groq regge una domanda al minuto: senza attesa la versione che viene dopo sembrerebbe peggiore.
    await dormi(q.web || x.da.includes('Web') ? 40_000 : 9_000);
  }
  esiti.push(e); writeFileSync(uscita, JSON.stringify(esiti, null, 1));
}
console.warn = muto; process.exit(0);
