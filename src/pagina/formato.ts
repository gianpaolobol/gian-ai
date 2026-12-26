import type { Allegato } from '@/lib/opere';

/** Le pagine web lette con il segnalibro e ciò che un'AI propone di scriverci. Non dipende da nessuna AI. */
export type CampoLetto = { etichetta: string; tipo: string; ora: string; scelte?: string[]; altre?: number; max?: number; tagliato?: boolean };
export type PaginaLetta = { titolo: string; indirizzo: string; campi: CampoLetto[] };
export type Compilazione = { indirizzo: string; campi: { etichetta: string; valore: string }[]; passi: string[] };

const chiave = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
export const stessa = (a: string, b: string) => chiave(a) === chiave(b);
/** Solo pagine web vere: niente `javascript:`, niente indirizzi con credenziali. */
export function indirizzoValido(t: string): string {
  try { const u = new URL(/^https?:\/\//i.test(t.trim()) ? t.trim() : `https://${t.trim()}`); return /^https?:$/.test(u.protocol) && !u.username && !u.password && (/\.[a-z]{2,}$/i.test(u.hostname) || u.hostname === 'localhost') ? u.href : ''; } catch { return ''; }
}

/** Il testo copiato dalla pagina, incollato nella casella insieme ad altro. */
const INCOLLATA = /<<<ALLEGATO (\w{6,40}) pagina ([^\n]*)\n([\s\S]*?)\n<<<FINE ALLEGATO/;
export function estraiPagina(testo: string): { resto: string; allegato: Allegato } | null {
  const m = INCOLLATA.exec(testo.replace(/\r\n/g, '\n')); if (!m) return null;
  return { resto: testo.replace(/\r\n/g, '\n').replace(m[0], ' ').replace(/[ \t]+\n/g, '\n').trim(), allegato: { id: m[1], tipo: 'pagina', nome: m[2].trim().slice(0, 120) || 'Pagina', scheda: m[3].slice(0, 6_500) } };
}
export function leggiScheda(scheda: string): PaginaLetta {
  const campi: CampoLetto[] = [], capo = scheda.split('\nTesto della pagina:')[0];
  for (const m of capo.matchAll(/^\[\[(.+?)\]\] (\{.*\})$/gm)) { try { const d = JSON.parse(m[2]); campi.push({ etichetta: m[1], tipo: String(d.tipo), ora: typeof d.ora === 'string' ? d.ora : '', scelte: Array.isArray(d.scelte) ? d.scelte.map(String) : undefined, altre: d.altre, max: d.max, tagliato: d.tagliato }); } catch { /* riga rovinata: il campo non esiste */ } }
  return { titolo: /^Pagina: (.*)$/m.exec(capo)?.[1] ?? '', indirizzo: indirizzoValido(/^Indirizzo: (.*)$/m.exec(capo)?.[1] ?? ''), campi };
}

/** Il corpo del blocco <<<PAGINA scritto da un'AI. */
export function leggiCompilazione(corpo: string): Compilazione {
  const righe = corpo.replace(/\r/g, '').split('\n'), r: Compilazione = { indirizzo: '', campi: [], passi: [] }; let campo: { etichetta: string; righe: string[] } | null = null, passi = false;
  const chiudi = () => { if (campo && !r.campi.some((x) => stessa(x.etichetta, campo!.etichetta))) r.campi.push({ etichetta: campo.etichetta, valore: campo.righe.join('\n').replace(/^\n+|\s+$/g, '') }); campo = null; };
  for (const x of righe) {
    const c = /^\s*(?:[-*]\s*)?\[\[(.+?)\]\]\s*:?\s*(.*)$/.exec(x), p = /^\s*(?:\*\*)?passi(?:\*\*)?\s*:\s*(?:\*\*)?\s*$/i.exec(x), a = !campo && !passi && /^\s*(?:indirizzo|url|link)\s*:\s*<?([^\s>]+)>?\s*$/i.exec(x);
    if (c) { chiudi(); passi = false; campo = { etichetta: c[1].trim(), righe: [c[2]] }; } else if (p) { chiudi(); passi = true; } else if (a) r.indirizzo = indirizzoValido(a[1]); else if (campo) (campo as { righe: string[] }).righe.push(x); else if (passi && x.trim()) r.passi.push(x.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim());
  }
  chiudi(); return r;
}
const RISERVATO = /pass(word|wd)|\b(cvv|cvc|otp|pin|iban|captcha)\b|numero (della )?carta|carta di (credito|debito)|codice (di verifica|di sicurezza)/i;
/** Perché la proposta non si può usare così com'è. Null = va bene. */
export function erroreCompilazione(corpo: string, scheda = ''): string | null {
  const c = leggiCompilazione(corpo), pagina = scheda ? leggiScheda(scheda) : null;
  if (!c.campi.length && !(c.indirizzo && !pagina)) return 'non c’è nessun campo da compilare: scrivi [[nome del campo]] e sotto il valore';
  for (const x of c.campi) {
    if (RISERVATO.test(x.etichetta)) return `«${x.etichetta}» lo compila l’utente: toglilo`;
    if (/\[(da completare|inserire|inserisci|tuo|tua|valore|xxx)[^\]]*\]/i.test(x.valore)) return `il valore di «${x.etichetta}» è un segnaposto: togli il campo e chiedi il dato all’utente`;
    if (!pagina) continue;
    const v = pagina.campi.find((y) => stessa(y.etichetta, x.etichetta)); if (!v) return `il campo «${x.etichetta}» non esiste nella pagina. Campi: ${pagina.campi.map((y) => y.etichetta).join(', ').slice(0, 300)}`;
    if (v.max && x.valore.length > v.max) return `«${x.etichetta}» è troppo lungo: al massimo ${v.max} caratteri, ne hai scritti ${x.valore.length}`;
    if (v.scelte && !v.altre && !x.valore.split(v.tipo === 'scelte' ? /\s*[|\n]\s*/ : /\n/).every((y) => v.scelte!.some((z) => stessa(z, y)))) return `per «${x.etichetta}» si può scegliere solo fra: ${v.scelte.join(', ').slice(0, 300)}`;
    if (v.tagliato && x.valore.includes('…') && x.valore.length < 700) return `il testo di «${x.etichetta}» è stato letto solo in parte: non riscriverlo tagliato`;
  }
  return null;
}
/** Ciò che finisce negli appunti e che il segnalibro sa leggere. */
export function pacchetto(c: Compilazione, scheda = ''): string {
  const p = scheda ? leggiScheda(scheda) : null, u = p?.indirizzo || c.indirizzo;
  return `<<<GIANAI1 ${JSON.stringify({ u, letta: p ? 1 : 0, c: c.campi.map((x) => { const v = p?.campi.find((y) => stessa(y.etichetta, x.etichetta)); return v ? { e: v.etichetta, v: x.valore, p: v.ora || (v.tipo === 'casella' ? 'no' : '') } : { e: x.etichetta, v: x.valore }; }) })}`;
}

export type Browser = { nome: string; indirizzo: string };
/** Su iPhone un sito può solo aprire l'altra app: chi è già nel browser giusto usa un collegamento normale. */
export function aperture(indirizzo: string, agente: string, installata: boolean): Browser[] {
  if (!indirizzo) return [];
  if (!/iPhone|iPad|iPod/.test(agente)) return [{ nome: 'Apri la pagina', indirizzo }];
  const chrome = /CriOS/.test(agente), safari = !chrome && !installata && !/FxiOS|EdgiOS|GSA/.test(agente);
  return [{ nome: 'Apri in Safari', indirizzo: safari ? indirizzo : `x-safari-${indirizzo}` }, { nome: 'Apri in Chrome', indirizzo: chrome ? indirizzo : indirizzo.replace(/^http/, 'googlechrome') }];
}
