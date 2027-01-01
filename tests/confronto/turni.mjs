// [Codex] Limiti dell'esperimento, indipendenti dai contatori di produzione.
// Gemini resta sotto 20 richieste complessive anche dopo la sonda da due.
// I due ruoli del 120B condividono un account. La ricerca ha un tetto proprio.
// Sui quattro esempi web riusciti il 120B ha usato in media 6452 token.
// Riserva margine anche per le chat. I tetti di richieste non provano il saldo.
export const stopHttp = stato => [401,402,403,429,432,433].includes(stato);
const GIORNO = { 'groq-120b': 30, 'web-groq': 10, 'web-tavily': 54, 'gemini-lite': 16, 'openrouter-free': 30, 'groq-qwen': 40, 'groq-20b': 40, 'cloudflare-120b': 24, 'cloudflare-20b': 40, 'cloudflare-gemma': 24 };
export function contatori(numero) {
  if (!Number.isInteger(numero) || numero < 1) throw Error('Versioni mancanti');
  const giorno = new Map(), minuto = new Map(), pause = new Map();
  return (candidati, nuove, ora = Date.now()) => {
    for (const [k, s] of Object.entries(nuove ?? {})) {
      if (Number.isFinite(s) && s > 0) pause.set(k, Math.max(pause.get(k) ?? 0, ora + s * 1000));
    }
    for (const c of candidati ?? []) {
      if (!Object.hasOwn(GIORNO, c.id) || !Number.isFinite(c.giorno) || !Number.isFinite(c.minuto)) continue;
      const chiavi = ['fornitore:' + c.fornitore, c.id];
      if (['groq-120b','web-groq'].includes(c.id)) chiavi.push('groq-120b', 'web-groq');
      if (chiavi.some(k => (pause.get(k) ?? 0) > ora)) continue;
      const n = giorno.get(c.id) ?? 0;
      const recenti = (minuto.get(c.id) ?? []).filter(t => t > ora - 60_000);
      if (n >= Math.min(c.giorno, Math.floor(GIORNO[c.id] / numero)) || recenti.length >= c.minuto) continue;
      giorno.set(c.id, n + 1);
      minuto.set(c.id, [...recenti, ora]);
      return c.id;
    }
    return null;
  };
}

// [Codex] Traccia separatamente i singoli turni. Un ripiego riuscito non
// cancella un 429 del primo tentativo. Nessuna attesa artificiale nel tempo.
export function valutaTurno(stato, passi, testo) {
  const chiamate = passi.filter(p => p[0] !== 'nota');
  const arresto = stopHttp(stato) || chiamate.some(p => p.length >= 4 && stopHttp(p[2]));
  const degradato = chiamate.some(p => p.length < 4 || !(p[2] >= 200 && p[2] < 300));
  const completo = stato === 200 && Boolean(testo?.trim());
  return { arresto, degradato, completo };
}
