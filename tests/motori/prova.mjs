// Confronta i due modelli di Groq che cercano sul web. Dodici richieste in tutto, poi si ferma. Nel registro solo esiti, tempi e consumi: mai le risposte.
import { DOMANDE } from './domande.mjs';

const MODELLI = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'], chiave = process.env.GROQ_API_KEY, finta = process.env.GROQ_BASE;
// Un indirizzo diverso vale solo per le prove su questo computer: con la chiave vera si parla soltanto con Groq.
if (finta && !/^http:\/\/127\.0\.0\.1:\d+$/.test(finta)) throw new Error('GROQ_BASE vale solo su 127.0.0.1.');
const base = finta ?? 'https://api.groq.com/openai/v1';
const attesa = Number(process.env.ATTESA ?? 61_000);
if (!chiave) throw new Error('Manca GROQ_API_KEY.');
const somma = Object.fromEntries(MODELLI.map((m) => [m, { giuste: 0, conPagine: 0, token: 0, secondi: 0, risposte: 0 }]));
fuori: for (const [i, [domanda, giusta]] of DOMANDE.entries()) for (const modello of MODELLI) {
  const t = Date.now();
  let r, c;
  try {
    r = await fetch(`${base}/chat/completions`, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', authorization: `Bearer ${chiave}` }, signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({ model: modello, reasoning_effort: 'low', max_completion_tokens: 2_000, tools: [{ type: 'browser_search' }], tool_choice: 'required', messages: [{ role: 'user', content: `${domanda} Rispondi in una riga.` }] }) });
    c = await r.json().catch(() => null);
  } catch { console.log(`${i + 1} ${modello}: nessuna risposta, ci si ferma`); break fuori; }
  if (r.status === 402) { console.log('402: ci si ferma, niente a pagamento.'); break fuori; }
  // Limite raggiunto, chiave rifiutata o errore: non si insiste con richieste di cui non si conosce l'esito.
  if (!r.ok) { console.log(`HTTP ${r.status}: ci si ferma.`); break fuori; }
  const m = c?.choices?.[0]?.message, usi = m?.executed_tools?.length ?? 0, token = c?.usage?.total_tokens ?? 0, s = (Date.now() - t) / 1_000, ok = giusta.test(m?.content ?? '');
  console.log(`${i + 1} ${modello}: HTTP ${r.status}, ${ok ? 'giusta' : 'sbagliata'}, usi del web ${usi}, token ${token}, ${s.toFixed(1)} s, richieste rimaste ${r.headers.get('x-ratelimit-remaining-requests') ?? '?'}`);
  const x = somma[modello]; if (r.ok) { x.risposte++; x.token += token; x.secondi += s; if (ok) x.giuste++; if (usi) x.conPagine++; }
  // 8.000 token al minuto per modello: i due si alternano, poi si aspetta.
  if (modello === MODELLI.at(-1) && i < DOMANDE.length - 1) await new Promise((f) => setTimeout(f, attesa));
}
for (const [m, x] of Object.entries(somma)) console.log(`TOTALE ${m}: ${x.giuste}/${DOMANDE.length} giuste, ${x.conPagine} con pagine, ${x.risposte ? Math.round(x.token / x.risposte) : 0} token a ricerca (200.000 al giorno), ${x.risposte ? (x.secondi / x.risposte).toFixed(1) : 0} s`);
