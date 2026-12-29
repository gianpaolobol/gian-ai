/**
 * Un lavoro che non sta in dieci richieste esterne si fa in due richieste dell'app. Fra l'una e l'altra ciò che il server ha già controllato viaggia
 * chiuso: l'app lo riporta senza poterlo leggere né cambiare. Vale pochi minuti, per la stessa persona e lo stesso scopo. Si può ripetere: chi scrive
 * qualcosa con una tappa deve accorgersi da sé della seconda volta.
 */
const DURATA = 120_000, MASSIMA = 600_000;
const enc = new TextEncoder();
const chiaveDi = async (segreto: string) => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(`tappa|${segreto}`)), 'AES-GCM', false, ['encrypt', 'decrypt']);
const legata = (scopo: string, utente: string) => enc.encode(`${scopo}\0${utente}`);

export async function chiudiTappa(segreto: string, scopo: string, utente: string, dati: object, adesso = Date.now(), dura = DURATA): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: legata(scopo, utente) }, await chiaveDi(segreto), enc.encode(JSON.stringify([adesso + Math.min(dura, MASSIMA), dati]))));
  let s = ''; for (const x of [...iv, ...c]) s += String.fromCharCode(x);
  return btoa(s);
}
/** Null = scaduta, cambiata, di un'altra persona o di un altro lavoro. */
export async function apriTappa<T>(segreto: string, scopo: string, utente: string, tappa: unknown, adesso = Date.now()): Promise<T | null> {
  if (typeof tappa !== 'string' || tappa.length > 40_000) return null;
  try {
    const b = Uint8Array.from(atob(tappa), (x) => x.charCodeAt(0));
    const [fino, dati] = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: legata(scopo, utente) }, await chiaveDi(segreto), b.subarray(12))));
    return adesso < fino && adesso > fino - MASSIMA - 60_000 ? (dati as T) : null;
  } catch { return null; }
}
export const improntaDi = async (x: unknown) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify(x))))));
