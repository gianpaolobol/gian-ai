import { leggiAllegato } from '@/lib/opere';

/**
 * Da dove viene ciò che c'è in una chat, deciso dal server e non dall'app.
 * Ogni risposta esce con una prova firmata: dice quali fonti riservate l'hanno toccata, anche nei turni prima. L'app la conserva e la rimanda.
 * Una risposta senza prova valida ha provenienza sconosciuta e vale come riservata: chi manomette o toglie la prova può solo chiudere, mai aprire.
 * Non serve leggere il database: la firma lega testo, utente e provenienza.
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
const firma = async (k: CryptoKey, utente: string, origini: string, testo: string) => b64(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${utente}\0${origini}\0${testo}`)));

/** Prova da consegnare insieme alla risposta: `o` = nessuna fonte riservata. */
export async function attesta(segreto: string, utente: string, testo: string, origini: ReadonlySet<Origine>): Promise<string> {
  const o = [...origini].sort().join('') || 'o';
  return `${o}.${await firma(await chiave(segreto), utente, o, testo)}`;
}

/** Fonti riservate presenti nella conversazione ricevuta. Le domande sono dell'utente; le risposte contano solo con la loro prova. */
export async function provenienza(segreto: string, utente: string, messaggi: { ruolo: string; testo: string; prova?: unknown }[]): Promise<Set<Origine>> {
  const tutte = new Set<Origine>(), k = await chiave(segreto);
  await Promise.all(messaggi.map(async (m) => {
    if (m.ruolo === 'user') { if (leggiAllegato(m.testo).allegato) tutte.add('f'); return; }
    const [o, f, resto] = typeof m.prova === 'string' && m.prova.length < 80 ? m.prova.split('.') : [];
    if (!o || !f || resto !== undefined || !/^(o|[?afgm]{1,5})$/.test(o)) { tutte.add('?'); return; }
    const attesa = await firma(k, utente, o, m.testo);
    let diverso = attesa.length ^ f.length;
    for (let i = 0; i < attesa.length; i++) diverso |= attesa.charCodeAt(i) ^ (f.charCodeAt(i) || 0);
    if (diverso) tutte.add('?'); else if (o !== 'o') for (const x of o) tutte.add(x as Origine);
  }));
  return tutte;
}
