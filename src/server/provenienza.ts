import { leggiAllegato } from '@/lib/opere';

/**
 * Da dove viene ciò che c'è in una chat, deciso dal server e non dall'app.
 * Ogni risposta esce con una prova firmata: dice quali fonti riservate l'hanno toccata, anche nei turni prima. L'app la conserva e la rimanda.
 * Una risposta senza prova valida ha provenienza sconosciuta e vale come riservata: chi manomette o toglie la prova può solo chiudere, mai aprire.
 * Non serve leggere il database: la firma lega utente, provenienza e tutta la conversazione fino a quella risposta.
 */
export type Origine = 'g' | 'm' | 'a' | 'f' | '?';
/** g = GitHub, m = memoria, a = dati di un'altra app, f = file o foto allegati, ? = non dimostrabile. */
export const ORIGINI: Record<Origine, string> = { g: 'GitHub', m: 'memoria', a: 'altra app', f: 'allegato', '?': 'sconosciuta' };
export type Classe = 'pubblico' | 'ordinario' | 'riservato' | 'derivato' | 'sconosciuto';

/** `adesso` = fonti usate in questo turno, `prima` = ereditate dalla conversazione. */
export function classe(adesso: ReadonlySet<Origine>, prima: ReadonlySet<Origine>, web = false): Classe {
  if (adesso.has('?') || prima.has('?')) return 'sconosciuto';
  return adesso.size ? 'riservato' : prima.size ? 'derivato' : web ? 'pubblico' : 'ordinario';
}
export const chiusa = (o: ReadonlySet<Origine>) => o.size > 0;

const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const chiave = (segreto: string) => crypto.subtle.importKey('raw', new TextEncoder().encode(`provenienza|${segreto}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const sha = async (t: string) => b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const firma = async (k: CryptoKey, utente: string, origini: string, catena: string) => b64(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${utente}\0${origini}\0${catena}`)));
/** Ogni messaggio si aggancia a tutti quelli prima: cambiarne, toglierne o aggiungerne uno rompe le prove successive. */
const aggancia = (catena: string, m: { ruolo: string; testo: string }) => sha(`${catena}\0${m.ruolo}\0${m.testo}`);
export type Storia = { origini: Set<Origine>; /** Impronta di tutta la conversazione fin qui. */ catena: string };

/** Prova da consegnare insieme alla risposta: `origini.impronta.firma`. `o` = nessuna fonte riservata. */
export async function attesta(segreto: string, utente: string, storia: Storia, testo: string, adesso: Iterable<Origine> = []): Promise<string> {
  const o = [...new Set([...storia.origini, ...adesso])].sort().join('') || 'o', catena = await aggancia(storia.catena, { ruolo: 'assistant', testo });
  return `${o}.${catena}.${await firma(await chiave(segreto), utente, o, catena)}`;
}
async function leggi(k: CryptoKey, utente: string, prova: unknown): Promise<{ origini: string; catena: string } | null> {
  const [o, catena, f, resto] = typeof prova === 'string' && prova.length <= 120 ? prova.split('.') : [];
  if (!o || !f || resto !== undefined || !/^(o|[?afgm]{1,5})$/.test(o) || !/^[\w-]{43}$/.test(catena)) return null;
  const attesa = await firma(k, utente, o, catena); let diverso = attesa.length ^ f.length;
  for (let i = 0; i < attesa.length; i++) diverso |= attesa.charCodeAt(i) ^ (f.charCodeAt(i) || 0);
  return diverso ? null : { origini: o === 'o' ? '' : o, catena };
}

/**
 * Fonti riservate presenti nella conversazione ricevuta. Di una chat lunga arrivano solo gli ultimi messaggi: `seme` è la prova dell'ultima
 * risposta rimasta fuori e porta con sé impronta e fonti di tutto ciò che manca. Senza, la storia è incompleta e vale come sconosciuta.
 * Limite: ciò che l'utente scrive o incolla di suo pugno non si può riconoscere come privato.
 */
export async function provenienza(segreto: string, utente: string, messaggi: { ruolo: string; testo: string; prova?: unknown }[], seme?: unknown): Promise<Storia> {
  const origini = new Set<Origine>(), k = await chiave(segreto), metti = (o: string) => { for (const x of o) origini.add(x as Origine); };
  const inizio = seme === undefined ? null : await leggi(k, utente, seme);
  if (seme !== undefined && !inizio) origini.add('?');
  let catena = inizio?.catena ?? ''; metti(inizio?.origini ?? '');
  for (const m of messaggi) {
    catena = await aggancia(catena, m);
    if (m.ruolo === 'user') { if (leggiAllegato(m.testo).allegato) origini.add('f'); continue; }
    const p = await leggi(k, utente, m.prova);
    if (!p || p.catena !== catena) origini.add('?'); else metti(p.origini);
  }
  return { origini, catena };
}
