/**
 * Quali modelli Gemini e Gemma rispondono gratis con la chiave di Gian, quanto sono veloci e quanto valgono in italiano.
 * Domande inventate, nessun dato personale. Si provano solo i modelli che la pagina dei prezzi dà gratuiti: mai Pro, Argon, immagini o voce.
 * Il conto non ha un pagamento collegato (confermato da Gian il 24/12/2026): oltre il gratuito Google risponde 429.
 */
const B = process.env.SONDA_BASE ?? 'https://generativelanguage.googleapis.com/v1beta', H = { 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '', 'content-type': 'application/json' };
const attesa = Number(process.env.SONDA_ATTESA ?? 13_000), dormi = (ms) => new Promise((f) => setTimeout(f, ms));
const pulisci = (t) => String(t ?? '').replace(/[A-Za-z0-9_-]{20,}|\d{8,}/g, '…').replace(/\s+/g, ' ').slice(0, 420);
const DOMANDE = [
  ['conto', 'Un prezzo di 250 euro aumenta del 20% e poi cala del 20%. Quanto costa alla fine? Una frase.', /240/],
  ['falloidea', 'Dopo quante ore compaiono i sintomi della sindrome falloidea? Due frasi.', /\b(6|8|10|12)\b/],
  ['mail', 'Scrivi una mail breve a un cliente: la bici è pronta, può ritirarla da domani, chiudiamo alle 19.', /19/],
];
const l = await fetch(`${B}/models?pageSize=1000`, { headers: H }), elenco = await l.json().catch(() => ({}));
if (!l.ok) { console.log('ELENCO', l.status, pulisci(elenco.error?.message)); process.exit(1); }
const nomi = (elenco.models ?? []).filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace('models/', ''));
console.log('PRESENTI', nomi.join(' | '));
const provo = nomi.filter((n) => /^(gemini|gemma)-/.test(n) && /flash|gemma|hydrogen|helium/.test(n) && !/pro|argon|image|tts|audio|live|embed|robot|transcri|translate|computer|native|latest|customtools|-\d{2}-\d{4}$|-00\d$/.test(n));
console.log('PROVO', provo.join(' | '), '\n');
const esito = {};
for (const [id, d, giusta] of DOMANDE) {
  for (const n of provo) {
    if (esito[n]?.fermo) continue;
    const t = Date.now();
    const r = await fetch(`${B}/models/${n}:generateContent`, { method: 'POST', headers: H, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: d }] }], generationConfig: { maxOutputTokens: 2_000 } }), signal: AbortSignal.timeout(60_000) }).catch((e) => ({ ok: false, status: e.name, json: async () => null }));
    const c = await r.json().catch(() => null), testo = (c?.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
    const quote = (c?.error?.details ?? []).flatMap((x) => x.violations ?? []).map((v) => `${v.quotaId}=${v.quotaValue}`).join(' ');
    const e = (esito[n] ??= { ok: 0, giuste: 0, ms: [], errori: [] });
    if (r.ok && testo) { e.ok++; e.ms.push(Date.now() - t); if (giusta.test(testo)) e.giuste++; } else { e.errori.push(`${r.status} ${quote}`); if ([400, 403, 404].includes(r.status) || /=0\b/.test(quote)) e.fermo = true; }
    console.log(`## ${id} ${n} ${r.status} ${Date.now() - t}ms ${quote}\n${pulisci(testo || c?.error?.message)}\n`);
  }
  await dormi(attesa);
}
console.log('===== ESITO =====');
for (const [n, e] of Object.entries(esito)) console.log(`${e.ok === DOMANDE.length ? 'FUNZIONA ' : e.ok ? 'A TRATTI ' : 'NON VA   '} ${n} risposte=${e.ok}/${DOMANDE.length} giuste=${e.giuste} media=${e.ms.length ? Math.round(e.ms.reduce((a, b) => a + b) / e.ms.length) : '-'}ms ${[...new Set(e.errori)].join(' ; ')}`);
