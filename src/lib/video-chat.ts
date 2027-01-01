// [Codex] Il ponte riceve solo un URL canonico. Mai il messaggio o la cronologia.
const siti = new Map([
  ['instagram.com', /^\/(?:reel|p|tv)\/[\w-]+\/?$/],
  ['tiktok.com', /^\/@[\w.-]+\/video\/\d+\/?$/],
  ['x.com', /^\/\w+\/status\/\d+\/?$/],
  ['twitter.com', /^\/\w+\/status\/\d+\/?$/],
  ['facebook.com', /^\/(?:reel|[\w.-]+\/videos)\/\d+\/?$/],
]);

export function linkVideo(testo: string) {
  if (!testo.includes('https://') || testo.length > 36000) return null;
  const links = testo.match(/https?:\/\/[^\s<>"']+/gi);
  if (links?.length !== 1) return null;
  const originale = links[0].replace(/[.,;!?)\]]+$/, '');
  if (originale.length > 2048 || !/^https:\/\/[a-zA-Z0-9.-]+\//.test(originale) ||
      /[^\x21-\x7e]|\\|\/\.{1,2}(?:\/|$)|%2e/i.test(originale)) return null;
  let u: URL; try { u = new URL(originale); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '');
  let url = '';
  if (['youtu.be', 'youtube.com', 'm.youtube.com'].includes(host)) {
    const ids = u.searchParams.getAll('v');
    const id = host === 'youtu.be' ? u.pathname.slice(1) : u.pathname === '/watch' ?
      (ids.length === 1 ? ids[0] : '') : /^\/(?:shorts|embed|live)\/([\w-]+)$/.exec(u.pathname)?.[1];
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    url = 'https://www.youtube.com/watch?v=' + id;
  } else if (siti.get(host)?.test(u.pathname)) url = 'https://' + host + u.pathname;
  if (!url) return null;
  return { url, sito: new URL(url).hostname.replace(/^www\./, ''), originale };
}

// [Codex] La sola punteggiatura rimasta dopo il link non è una domanda.
export function domandaVideo(testo: string, originale: string) {
  const residuo = testo.replace(originale, '').trim();
  return /[^\s\p{P}]/u.test(residuo) ? residuo : 'Riassumi il video e cita i minuti dei passaggi principali.';
}

export async function leggiVideo(url: string, signal: AbortSignal) {
  if (linkVideo(url)?.url !== url) throw new Error('Link video non valido.');
  const risposta = await fetch('http://127.0.0.1:47832/sottotitoli', {
    method: 'POST', headers: { 'Content-Type': 'application/x-gian-video' }, body: url,
    signal, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
  });
  if (risposta.status === 502 || risposta.status === 504)
    throw new ErrorVideo('Il ponte non ha completato il recupero. Controlla la connessione e l’accesso al video oppure allega un file SRT o VTT.');
  if (risposta.status === 422) throw new ErrorVideo('Sottotitoli non disponibili o incompleti. Puoi allegare un file SRT o VTT.');
  if (risposta.status === 429) throw new ErrorVideo('Studia video è occupato. Riprova tra poco.');
  const n = Number(risposta.headers.get('content-length'));
  if (!risposta.ok || risposta.headers.get('content-type')?.split(';')[0] !== 'text/vtt' ||
      !Number.isInteger(n) || n < 1 || n > 2_000_000 || risposta.headers.has('content-encoding')) throw new Error();
  const dati = await risposta.arrayBuffer();
  if (dati.byteLength !== n) throw new Error();
  const { sottotitoli } = await import('@/documenti/sottotitoli');
  return sottotitoli(new TextDecoder('utf-8', { fatal: true }).decode(dati));
}
export class ErrorVideo extends Error {}
