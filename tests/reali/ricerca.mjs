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
const corto = (v) => typeof v === 'string' ? v.slice(0, 260) : Array.isArray(v) ? v.slice(0, 3).map(corto) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, corto(x)])) : v;
const web = `${sistema} Nelle ricerche usa solo parole generiche.`;
const base = { model: 'openai/gpt-oss-120b', tools: [{ type: 'browser_search' }], reasoning_effort: 'low', max_completion_tokens: 2000 };
const prove = [
  ['richiesta', { ...base, tool_choice: 'required', messages: [{ role: 'system', content: web }, { role: 'user', content: 'Quali sono le notizie principali di oggi in Italia?' }] }],
  ['seguito', { ...base, tool_choice: 'required', messages: [{ role: 'system', content: web }, { role: 'user', content: 'Che tempo fa oggi a Bologna?' }, { role: 'assistant', content: 'Oggi a Bologna ci sono nuvole e 8 gradi.' }, { role: 'user', content: 'e domani a Modena?' }] }],
];
for (const [nome, corpo] of prove) {
  await attendi(62);
  const { r, dati, secondi } = await chiama(corpo);
  const m = dati?.choices?.[0]?.message;
  console.log(`\n===== ${nome} http=${r.status} secondi=${secondi} token=${dati?.usage?.total_tokens} attesa=${r.headers.get('retry-after')}`);
  if (dati?.error) console.log(String(dati.error.message).replace(/org_\w+/g, 'org').slice(0, 300));
  console.log('CHIAVI ' + Object.keys(m ?? {}).join(','));
  for (const t of m?.executed_tools ?? []) console.log('STRUMENTO ' + JSON.stringify(corto(t)));
  console.log((m?.content ?? '').slice(0, 1500));
}
