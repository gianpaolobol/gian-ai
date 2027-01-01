// [Codex] Stesso controllo nella chat e nella prova dei motori.
// L'indirizzo è interpretabile. Questo non prova che la pagina sia stata letta.
/** @param {unknown} v
 *  @returns {v is string} */
export function urlFonte(v) {
  if (typeof v !== 'string' || !/^https?:\/\/[^/\\?#]/i.test(v) || /[\s"<>\\\x00-\x1f\x7f]/.test(v)) return false;
  try {
    const u = new URL(v);
    const host = u.hostname.toLowerCase().replace(/\.+$/, '');
    return (u.protocol === 'https:' || u.protocol === 'http:') && Boolean(host)
      && !u.username && !u.password && host !== 'exa.ai' && host !== 'www.exa.ai';
  } catch {
    return false;
  }
}
