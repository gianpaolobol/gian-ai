// Prova reale, solo pagine pubbliche di enti: cosa si vede dei social con i motori gratuiti. Circa 9 crediti Tavily e 2 richieste Groq.
const T = process.env.TAVILY_KEY, G = process.env.GROQ_API_KEY;
const tav = async (via, corpo) => { const r = await fetch(`https://api.tavily.com/${via}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${T}` }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(40000) }); return [r.status, await r.json().catch(() => null)]; };
const corto = (s, n = 160) => String(s ?? '').replace(/\s+/g, ' ').slice(0, n);
const SOCIAL = { reddit: 'reddit.com', youtube: 'youtube.com', instagram: 'instagram.com', facebook: 'facebook.com', tiktok: 'tiktok.com', x: 'x.com', linkedin: 'linkedin.com' };
for (const [nome, d] of Object.entries(SOCIAL)) {
  try {
    const [s, c] = await tav('search', { query: `Comune di Bologna ${nome}`, search_depth: 'basic', auto_parameters: false, max_results: 3, include_domains: [d] });
    console.log(`## cerca ${nome}: HTTP ${s}, ${c?.results?.length ?? 0} risultati ${s === 200 ? '' : corto(JSON.stringify(c))}`);
    for (const r of c?.results ?? []) console.log(`- ${r.url} | ${corto(r.title, 70)} | ${corto(r.content)}`);
  } catch (e) { console.log(`## cerca ${nome}: ${e.name}`); }
}
try {
  const [s, c] = await tav('extract', { urls: ['https://www.instagram.com/comunebologna/', 'https://www.facebook.com/comunedibologna', 'https://www.youtube.com/@comunedibologna', 'https://www.reddit.com/r/bologna/', 'https://www.tiktok.com/@comunedibologna'], extract_depth: 'basic', format: 'text' });
  console.log(`## leggi pagine: HTTP ${s}`);
  for (const r of c?.results ?? []) console.log(`- OK ${r.url} (${r.raw_content?.length}) ${corto(r.raw_content, 300)}`);
  for (const r of c?.failed_results ?? []) console.log(`- NO ${r.url} ${corto(r.error)}`);
} catch (e) { console.log(`## leggi: ${e.name}`); }
for (const q of ['Cosa dicono gli utenti su Reddit della vita a Bologna? Cerca su reddit.com.', 'Quali sono gli ultimi post pubblici del Comune di Bologna su Instagram o Facebook?']) {
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${G}` }, body: JSON.stringify({ model: 'openai/gpt-oss-120b', reasoning_effort: 'low', max_completion_tokens: 1500, tools: [{ type: 'browser_search' }], tool_choice: 'required', messages: [{ role: 'user', content: q }] }), signal: AbortSignal.timeout(50000) });
    const c = await r.json().catch(() => null), m = c?.choices?.[0]?.message;
    console.log(`## Groq: HTTP ${r.status} | ${q}\n${corto(m?.content, 700)}`);
    for (const t of m?.executed_tools ?? []) console.log(`- ${t.name ?? t.type}: ${(t.search_results?.results ?? []).map((x) => x.url).slice(0, 6).join(' ')}`);
  } catch (e) { console.log(`## Groq: ${e.name}`); }
}
