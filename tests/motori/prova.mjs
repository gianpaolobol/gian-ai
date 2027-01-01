// Confronta i due modelli di Groq che cercano sul web. Dodici richieste in tutto, poi si ferma. Nel registro solo esiti, tempi e consumi: mai le risposte.
import { DOMANDE } from './domande.mjs';

const MODELLI = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'], chiave = process.env.GROQ_API_KEY, finta = process.env.GROQ_BASE;
// Un indirizzo diverso vale solo per le prove su questo computer: con la chiave vera si parla soltanto con Groq.
if (finta && !/^http:\/\/127\.0\.0\.1:\d+$/.test(finta)) throw new Error('GROQ_BASE vale solo su 127.0.0.1.');
const base = finta ?? 'https://api.groq.com/openai/v1';
const attesa = finta ? Number(process.env.ATTESA ?? 61_000) : 61_000;
if (!chiave) throw new Error('Manca GROQ_API_KEY.');
const somma = Object.fromEntries(MODELLI.map((m) => [m, { giuste: 0, conPagine: 0, token: 0, secondi: 0, inviiRiusciti: 0, risposte: 0 }]));
fuori: for (const [i, [domanda, giusta]] of DOMANDE.entries()) for (const modello of MODELLI) {
  // [Codex] Pausa prima della coppia anche se il secondo modello ha omesso il web.
  if (i > 0 && modello === MODELLI[0]) await new Promise(f => setTimeout(f, attesa));
  const t = Date.now();
  let r, c;
  try {
    r = await fetch(`${base}/chat/completions`, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', authorization: `Bearer ${chiave}` }, signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({ model: modello, reasoning_effort: 'low', max_completion_tokens: 2_000, tools: [{ type: 'browser_search' }], tool_choice: 'required', messages: [{ role: 'system', content: 'Cerca sul web prima di rispondere, anche quando conosci già la risposta. Verifica il dato su una pagina pertinente.' }, { role: 'user', content: `${domanda} Rispondi in una riga.` }] }) });
    c = await r.json().catch(() => null);
  } catch { console.log(`${i + 1} ${modello}: nessuna risposta, ci si ferma`); break fuori; }
  if (r.status === 402) { console.log('402: ci si ferma, niente a pagamento.'); break fuori; }
  // [Codex] La mancata chiamata allo strumento riguarda una sola domanda.
  // Non ripeterla, non registrare il corpo e non cambiare il limite di invii.
  if (r.status === 400 && c?.error?.code === 'tool_use_failed') {
    console.log(i + 1, modello, 'HTTP 400 tool_use_failed');
    continue;
  }
  // Limite raggiunto, chiave rifiutata o errore: non si insiste con richieste di cui non si conosce l'esito.
  if (!r.ok) { console.log(`HTTP ${r.status}: ci si ferma.`); break fuori; }
  const m = c?.choices?.[0]?.message;
  const usi = Array.isArray(m?.executed_tools) ? m.executed_tools.length : 0;
  const fonte = usi > 0 && m.executed_tools.some(t => Array.isArray(t?.search_results?.results) &&
    t.search_results.results.some(p => typeof p?.url === 'string' && /^https?:\/\/[^\s"<>]+$/.test(p.url) && !/^https?:\/\/(www\.)?exa\.ai\//.test(p.url)));
  const completa = typeof m?.content === 'string' && m.content.trim() && c.choices[0].finish_reason === 'stop';
  const token = c?.usage?.total_tokens ?? 0, s = (Date.now() - t) / 1_000, ok = completa && fonte && giusta.test(m?.content ?? '');
  console.log(`${i + 1} ${modello}: HTTP ${r.status}, ${ok ? 'giusta' : 'sbagliata'}, usi del web ${usi}, token ${token}, ${s.toFixed(1)} s, richieste rimaste ${r.headers.get('x-ratelimit-remaining-requests') ?? '?'}`);
  const x = somma[modello]; if (r.ok) { x.inviiRiusciti++; if (completa) x.risposte++; x.token += token; x.secondi += s; if (ok) x.giuste++; if (fonte) x.conPagine++; }
}
for (const [m, x] of Object.entries(somma)) console.log(`TOTALE ${m}: ${x.giuste}/${DOMANDE.length} giuste, ${x.conPagine} con pagine, ${x.inviiRiusciti ? Math.round(x.token / x.inviiRiusciti) : 0} token a ricerca (200.000 al giorno), ${x.inviiRiusciti ? (x.secondi / x.inviiRiusciti).toFixed(1) : 0} s`);

// [Codex] Un campione parziale non deve risultare verde in CI.
if (Object.values(somma).some(x => x.risposte !== DOMANDE.length || x.conPagine !== DOMANDE.length)) {
  console.log('INCOMPLETO: verifica gli esiti prima di confrontare i modelli.');
  process.exitCode = 1;
}
