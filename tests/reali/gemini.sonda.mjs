/**
 * Quali modelli Gemini e Gemma gratuiti rispondono con la chiave di Gian. Domande inventate, nessun dato personale.
 * Elenco chiuso (pagina dei prezzi di Google, 27/12/2026): un modello nuovo si aggiunge a mano. Al massimo 14 richieste, stop al primo 402.
 * Parte solo se Gian ha scritto la verifica del conto. Nei registri solo esiti e tempi, mai le risposte.
 */
import { pathToFileURL } from 'node:url';
export const MODELLI = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen', 'gemma-4-31b-it', 'gemma-4-26b-a4b-it'];
export const DOMANDE = [
  ['conto', 'Un prezzo di 250 euro aumenta del 20% e poi cala del 20%. Quanto costa alla fine? Una frase.', /\b240\b/],
  ['mail', 'Scrivi una mail breve a un cliente: la bici è pronta, può ritirarla da domani, chiudiamo alle 19.', /\b19\b/],
];
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
export function verificato(env, adesso = Date.now()) {
  const data = /(?:^|,)\s*gemini:(\d{4}-\d{2}-\d{2})\s*(?:,|$)/.exec(env.FORNITORI_GRATUITI_VERIFICATI ?? '')?.[1], giorni = data ? (adesso - Date.parse(`${data}T00:00:00Z`)) / 86_400_000 : NaN;
  return giorni >= -1 && giorni <= 30;
}
/** `chiama` si inietta solo nei test: l'indirizzo vero non si può cambiare da fuori. */
export async function sonda(env, chiama = fetch, scrivi = console.log, pausa = 13_000) {
  if (!env.GEMINI_API_KEY || !verificato(env)) { scrivi('FERMO: manca la chiave o la verifica del conto scritta da Gian'); return null; }
  const esito = Object.fromEntries(MODELLI.map((m) => [m, { ok: 0, giuste: 0, ms: [], errori: [] }]));
  for (const [i, [, d, giusta]] of DOMANDE.entries()) {
    if (i) await new Promise((f) => setTimeout(f, pausa));
    for (const m of MODELLI) {
      const e = esito[m]; if (e.errori.length) continue;
      const t = Date.now();
      const r = await chiama(`${BASE}/${m}:generateContent`, { method: 'POST', redirect: 'error', headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: d }] }], generationConfig: { maxOutputTokens: 1_500 } }), signal: AbortSignal.timeout(60_000) }).catch(() => null);
      const c = await r?.json().catch(() => null), testo = (c?.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
      if (r?.status === 402) { scrivi('FERMO: 402, il conto chiede un pagamento'); return null; }
      if (r?.ok && testo) { e.ok++; e.ms.push(Date.now() - t); if (giusta.test(testo)) e.giuste++; }
      else e.errori.push(`${r?.status ?? 'rete'}${(c?.error?.details ?? []).flatMap((x) => x.violations ?? []).map((v) => ` limite=${Number(v.quotaValue)}`).join('')}`);
    }
  }
  for (const [m, e] of Object.entries(esito)) scrivi(`${e.ok === DOMANDE.length ? 'FUNZIONA' : e.ok ? 'A TRATTI' : 'NON VA  '} ${m} giuste=${e.giuste}/${DOMANDE.length} media=${e.ms.length ? Math.round(e.ms.reduce((a, b) => a + b) / e.ms.length) : '-'}ms ${e.errori.join(' ')}`);
  return esito;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit((await sonda(process.env)) ? 0 : 1);
