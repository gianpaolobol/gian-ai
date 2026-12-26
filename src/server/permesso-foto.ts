/**
 * Il tasto «Fai leggere la foto a un'AI» visto dal server. L'app chiede il permesso con l'impronta della foto che sta per mandare; il server
 * lo firma e vale solo per quella persona, quella foto, quelle domande, i fornitori scritti nel permesso e dieci minuti. Un permesso inventato o copiato non passa.
 * Limite: che un dito abbia davvero premuto lo sa solo l'app. Chi usa il proprio accesso senza l'app decide comunque delle proprie foto.
 */
import { improntaFoto } from '@/lib/impronta';

const DURA = 10 * 60_000, enc = new TextEncoder();
const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const firma = async (segreto: string, parti: (string | number)[]) => {
  const k = await crypto.subtle.importKey('raw', enc.encode(`foto|${segreto}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', k, enc.encode(parti.join('\0'))));
};
/** `scopo` è fisso: leggerla per rispondere in chat. Non vale per il motore 3D. `per` = i fornitori nominati quando l'utente ha premuto. */
const parti = async (utente: string, foto: string, impronta: string, domande: string[], n: number, scade: number, per: string) =>
  ['leggere-in-chat', utente, foto, impronta, await improntaFoto(JSON.stringify(domande.slice(0, n))), n, scade, per];
export async function firmaPermesso(segreto: string, utente: string, foto: string, impronta: string, domande: string[], lettori: readonly string[], adesso = Date.now()): Promise<string> {
  const n = domande.length, scade = adesso + DURA, per = lettori.join('+'); return `${n}.${scade}.${per}.${await firma(segreto, await parti(utente, foto, impronta, domande, n, scade, per))}`;
}
/** Quante domande copre e chi può leggerla. Null = non vale. */
export async function permessoValido(segreto: string, utente: string, foto: string, immagine: string | undefined, domande: string[], p: unknown, adesso = Date.now()): Promise<{ n: number; lettori: string[] } | null> {
  const m = typeof p === 'string' ? /^(\d{1,3})\.(\d{13})\.([a-z+]{1,60})\.([\w-]{43})$/.exec(p) : null, n = Number(m?.[1]), scade = Number(m?.[2]);
  if (!m || !immagine || scade < adesso || n < 1 || n > domande.length) return null;
  const atteso = await firma(segreto, await parti(utente, foto, await improntaFoto(immagine), domande, n, scade, m[3])); let d = 0;
  for (let i = 0; i < atteso.length; i++) d |= atteso.charCodeAt(i) ^ m[4].charCodeAt(i);
  return d ? null : { n, lettori: m[3].split('+') };
}
