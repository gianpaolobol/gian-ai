/**
 * Fa rispondere più versioni alle stesse domande, con le AI e i motori veri. Il database è finto e in memoria: nessun dato di nessuno.
 * Uso: node raccogli.mjs uscita.json nome=percorso/chat.mjs …   Le chiavi arrivano dall'ambiente e non si scrivono mai.
 */
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { contatori, stopHttp, valutaTurno } from './turni.mjs';
import { DOMANDE, RICORDI } from './domande.mjs';

const [uscita, ...versioni] = process.argv.slice(2), dormi = (ms) => new Promise((f) => setTimeout(f, ms));
// [Codex] Stessa configurazione per i due commit. Le versioni prive di questa modalità ignorano il parametro.
process.env.ORDINE_PRESTAZIONI = "qualita";
console.log("Confronto con ORDINE_PRESTAZIONI=qualita");
Object.assign(process.env, { EXPO_PUBLIC_SUPABASE_URL: 'http://db.finto', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 'segreto-finto-del-confronto', PROPRIETARIO_EMAIL: 'prova@esempio.it' });
// [Codex] Stato distinto per versione, attesa comune fra invii sullo stesso conto.
let scegli, passi = [], fermo = false, incompleto = false;
const vera = globalThis.fetch, dai = (x) => Response.json(x);
globalThis.fetch = async (u, init) => {
  const url = String(u?.url ?? u);
  if (!url.startsWith('http://db.finto')) {
    if (fermo) throw Error('Prova interrotta');
    const t = Date.now(), r = await vera(u, init).catch((e) => { passi.push([new URL(url).host.replace(/^api\./, ''), e.name, Date.now() - t]); throw e; });
    if (stopHttp(r.status)) fermo = true;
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
  if (rpc === 'fine_turno' || rpc === 'metti_in_pausa' || rpc === 'correggi_uso') scegli([], a.p_pause);
  return new Response(null, { status: 204 });
};
const muto = console.warn; console.warn = (...x) => passi.push(['nota', String(x[0]).slice(0, 80)]);

if (!versioni.length || new Set(versioni.map(v => v.split("=")[0])).size !== versioni.length) throw Error("Servono versioni distinte");
const scelte = process.env.SOLO?.split(',').map(s => s.trim());
if (scelte && (new Set(scelte).size !== scelte.length || scelte.some(id => !DOMANDE.some(q => q.id === id)))) {
  throw Error('Selezione inesistente o duplicata');
}
const campione = DOMANDE.filter(q => !scelte || scelte.includes(q.id));
const confronto = versioni.length > 1;
const rotte = [];
for (const v of versioni) { const [nome, file] = v.split('='); rotte.push({ nome, POST: (await import(pathToFileURL(file).href)).POST, scegli: contatori(versioni.length) }); }
const esiti = [];
const chiedi = async (r, q) => {
  scegli = r.scegli; const messaggi = [], turni = []; let ultimo = null, ms = 0; passi = [];
  for (const testo of q.d) {
    const inizio = passi.length;
    messaggi.push({ ruolo: 'user', testo });
    const t = Date.now();
    try {
      const risposta = await r.POST(new Request('http://app/api/chat', { method: 'POST', headers: { authorization: 'Bearer finto', 'content-type': 'application/json' }, body: JSON.stringify({ messaggi, web: true, riservata: messaggi.some((m) => m.memoria) }) }));
      ms = Date.now() - t;
      const dati = await risposta.json().catch(() => null);
      ultimo = { ...(dati && typeof dati === 'object' ? dati : { errore: 'illeggibile' }), stato: risposta.status };
    } catch {
      ms = Date.now() - t;
      ultimo = { stato: 0, errore: 'eccezione della rotta' };
    }
    if (typeof ultimo.testo !== 'string') ultimo.testo = '';
    messaggi.push({ ruolo: 'assistant', testo: ultimo.testo || '(errore)', prova: ultimo.prova, memoria: Boolean(ultimo.memoria) });
    const chiamate = passi.slice(inizio);
    const esito = valutaTurno(ultimo.stato, chiamate, ultimo.testo);
    turni.push({ ms, stato: ultimo.stato, ...esito });
    if (esito.arresto) fermo = true;
    if (!esito.completo || fermo) { incompleto = true; break; }
    // Riposo anche fra due versioni e fra due turni della stessa conversazione.
    if (chiamate.some(p => p[0] === 'groq.com')) await dormi(61_000);
    else if (chiamate.some(p => p[0] !== 'nota')) await dormi(13_000);
  }
  return { ms, turni, stato: ultimo.stato, testo: ultimo.testo ?? '', errore: ultimo.errore ?? ultimo.messaggio, da: [ultimo.modello, ultimo.fornitore, ultimo.web && 'Web', ultimo.memoria && 'Memoria'].filter(Boolean).join(' · '), chiede: ultimo.chiediConsenso, passi };
};
for (const [i, q] of campione.entries()) {
  // L'ordine ruota: chi risponde per primo trova le quote più libere.
  const giro = rotte.map((_, k) => rotte[(k + i) % rotte.length]), e = { id: q.id, d: q.d, web: Boolean(q.web), risposte: {} };
  for (const r of giro) {
    const x = await chiedi(r, q);
    if (!x.turni || x.turni.length !== q.d.length) incompleto = true;
    x.confrontabile = confronto && Boolean(x.turni?.length === q.d.length && x.turni.every(t => t.completo && !t.degradato));
    x.certo = x.testo ? (q.vietata?.test(x.testo) ? false : q.giusta ? q.giusta.test(x.testo) : null) : false;
    e.risposte[r.nome] = x; console.log(`${q.id.padEnd(14)} ${r.nome.padEnd(9)} ${String(x.ms).padStart(6)}ms ${x.certo === null ? '  ?' : x.certo ? ' sì' : ' NO'} ${x.da} ${x.errore ?? ''}`);
    if (fermo || incompleto) break;
  }
  e.confrontabile = confronto && Object.keys(e.risposte).length === rotte.length && Object.values(e.risposte).every(x => x.confrontabile);
  esiti.push(e); writeFileSync(uscita, JSON.stringify(esiti, null, 1));
  if (fermo || incompleto) break;
}
console.warn = muto;
console.log(confronto ? 'Confronto' : 'Prova singola', 'richiesti', campione.length, 'eseguiti', esiti.length, 'confrontabili', esiti.filter(e => e.confrontabile).length);
if (incompleto) console.error('Turno incompleto o arresto. Campione non valido.');
if (fermo) console.error('FERMO per autorizzazione, costo o quota. Campione non valido.');
process.exit(fermo || incompleto || !esiti.length ? 1 : 0);
