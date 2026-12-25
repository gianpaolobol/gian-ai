// Prova manuale della ricerca web di Groq con la chiave vera. Domande inventate, nessun dato personale, nessuna pubblicazione.
// Non scrive mai la chiave. Si ferma se il conto non risulta gratuito.
const chiave = process.env.GROQ_API_KEY;
if (!chiave) { console.log('MANCA la chiave GROQ_API_KEY'); process.exit(1); }
const attendi = (s) => new Promise((ok) => setTimeout(ok, s * 1000));
const oggi = new Date().toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

async function chiama(corpo) {
  const inizio = Date.now();
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', headers: { authorization: `Bearer ${chiave}`, 'content-type': 'application/json' },
    body: JSON.stringify(corpo), signal: AbortSignal.timeout(90_000),
  });
  const dati = await r.json().catch(() => null);
  return { r, dati, secondi: ((Date.now() - inizio) / 1000).toFixed(1) };
}

// Prima si controlla il conto: con limiti giornalieri alti non sarebbe quello gratuito.
const c = await chiama({ model: 'openai/gpt-oss-20b', messages: [{ role: 'user', content: 'Rispondi solo: ok' }], reasoning_effort: 'low', max_completion_tokens: 50 });
const limite = Number(c.r.headers.get('x-ratelimit-limit-requests') ?? NaN);
console.log(`CONTO http=${c.r.status} richieste/giorno=${limite} token/minuto=${c.r.headers.get('x-ratelimit-limit-tokens')}`);
if (!c.r.ok || !(limite <= 1000)) { console.log('FERMO: il piano gratuito non è confermato, nessuna ricerca eseguita'); process.exit(1); }

const sistema = `Oggi è ${oggi}. Rispondi in italiano, in breve, solo con ciò che trovi nella ricerca, e indica i siti usati.`;
const tv = 'Che film ci sono stasera in TV in Italia in prima serata, e quali sono i film migliori su Netflix Italia in questo momento?';
const meteo = 'Che tempo fa domani a Bologna?';
const ricerca = { tools: [{ type: 'browser_search' }], tool_choice: 'required', reasoning_effort: 'low', max_completion_tokens: 2000 };
const prove = [
  ['openai/gpt-oss-120b', tv, ricerca], ['openai/gpt-oss-20b', tv, ricerca],
  ['groq/compound-mini', tv, {}], ['groq/compound', tv, {}],
  ['openai/gpt-oss-120b', meteo, ricerca], ['groq/compound-mini', meteo, {}],
];
for (const [model, domanda, extra] of prove) {
  await attendi(62); // il limite di token è al minuto
  console.log(`\n===== ${model} | ${domanda}`);
  try {
    const { r, dati, secondi } = await chiama({ model, messages: [{ role: 'system', content: sistema }, { role: 'user', content: domanda }], ...extra });
    const m = dati?.choices?.[0]?.message;
    const usati = m?.executed_tools ?? [];
    console.log(`http=${r.status} secondi=${secondi} token=${JSON.stringify(dati?.usage?.total_tokens ?? null)} fine=${dati?.choices?.[0]?.finish_reason} strumenti=${usati.map((t) => t.type ?? t.name).join(',') || 'nessuno'} rimaste=${r.headers.get('x-ratelimit-remaining-requests')}`);
    if (dati?.error) console.log(`ERRORE ${dati.error.code ?? ''} ${String(dati.error.message ?? '').replace(/org_\w+/g, 'org').slice(0, 400)}`);
    console.log((m?.content ?? '').slice(0, 2500) || '(nessun testo)');
  } catch (e) { console.log(`ERRORE ${e?.name}`); }
}
