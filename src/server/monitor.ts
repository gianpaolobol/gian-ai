// [Codex] Solo misure numeriche. Mai salvare messaggi, intestazioni complete o errori grezzi.
import { MODELLI } from './modelli';
import { MOTORI } from './ricerca';

const ammessi = new Set([...MODELLI, ...MOTORI].map(m => m.id));
const numero = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100_000_000 ? n : null;

export function misura(id: string, inizio: number, risposta?: Response, dati?: { usage?: { prompt_tokens?: number; completion_tokens?: number; credits?: number }; error?: { message?: string } } | null) {
  if (!ammessi.has(id)) return null;
  const header = (nome: string) => {
    const v = risposta?.headers?.get?.('x-ratelimit-remaining-' + nome);
    return id.startsWith('groq-') || id === 'web-groq' ? v && /^\d+$/.test(v) ? numero(Number(v)) : null : null;
  };
  const msg = dati?.error?.message;
  const motivo = risposta?.status !== 429 || typeof msg !== 'string' ? 0
    : /output tokens per minute/i.test(msg) ? 1 : /tokens per day/i.test(msg) ? 2 : 0;
  return { modello: id, osservato: new Date().toISOString(), stato: risposta?.status ?? 0, ms: numero(Math.round(performance.now() - inizio)) ?? 0,
    ingresso: numero(dati?.usage?.prompt_tokens), uscita: numero(dati?.usage?.completion_tokens),
    crediti: id === 'web-tavily' ? numero(dati?.usage?.credits) : null,
    richieste: header('requests'), minuto: header('tokens'), motivo };
}
export type Misura = NonNullable<ReturnType<typeof misura>>;
export type Statistica = { modello: string; invii: number; errori: number; limiti: number; indisponibili: number; durata: number;
  ingresso: number; uscita: number; crediti: number; richieste: number | null; minuto: number | null; visto: string; otp: number; tpd: number };

// [Codex] GET di soli metadati. Il limite della singola chiave può essere più stretto.
async function consultaTavily(chiave: string, chiedi = fetch) {
  try {
    const signal = AbortSignal.timeout(2500);
    const r = await chiedi('https://api.tavily.com/usage', {
      method: 'GET', redirect: 'error', cache: 'no-store', signal,
      headers: { authorization: 'Bearer ' + chiave },
    });
    if (!r.ok) { await r.body?.cancel(); return null; }
    const { account, key } = await r.json();
    const totale = numero(account?.plan_limit), usati = numero(account?.plan_usage);
    if (!totale || usati === null || account?.current_plan?.toLowerCase() !== 'researcher' || totale > 1000) return null;
    const limite = numero(key?.limit), uso = numero(key?.usage);
    if (!key || !Object.prototype.hasOwnProperty.call(key, "limit")) return null;
    if (key.limit != null && (limite == null || uso == null)) return null;
    return { totale, usati, paygoUso: numero(account.paygo_usage), paygoLimite: numero(account.paygo_limit),
      residui: Math.max(0, Math.min(totale - usati, limite == null ? totale : limite - uso!)) };
  } catch { return null; }
}

// [Codex] Una consultazione al minuto per processo anche con più schede aperte.
let lettura: { chiave: string; fino: number; dato: ReturnType<typeof consultaTavily> } | undefined;
export function leggiTavily(chiave: string, chiedi = fetch) {
  if (chiedi !== fetch) return consultaTavily(chiave, chiedi);
  if (!lettura || lettura.chiave !== chiave || lettura.fino <= Date.now())
    lettura = { chiave, fino: Date.now() + 60_000, dato: consultaTavily(chiave, chiedi) };
  return lettura.dato;
}
