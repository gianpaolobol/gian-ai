import { DbApi } from './db-api.mjs';

/** Per le prove che non riguardano il turno: il database dice sì all'apertura e prende nota della fine. `turni.n` conta queste richieste, che fanno parte delle dieci. */
export const turni = { n: 0 };
const db = new DbApi();
type F = (url: string, init?: RequestInit) => Promise<Response>;
export const conTurni = (f: F): F => async (url, init) => {
  if (/\/rpc\/(apri_lavoro|fine_turno)$/.test(url)) { turni.n++; return url.endsWith('apri_lavoro') ? Response.json('ok') : new Response(null, { status: 204 }); }
  if (url.endsWith('/rpc/approvazione_di')) { turni.n++; return Response.json(db.chiama('approvazione_di', JSON.parse(String(init?.body))).corpo); }
  return f(url, init);
};
/** Come l'app: se la prima risposta è `continua` manda la seconda. `nota` riceve il numero di richieste esterne di ognuna, turno compreso. */
export async function aTappe(manda: (corpo: object) => Promise<Response>, corpo: object, esterne: () => number = () => 0, nota: (n: number) => void = () => {}): Promise<Response> {
  const una = async (c: object) => { const prima = esterne() + turni.n, r = await manda(c), t = await r.text(); nota(esterne() + turni.n - prima); return new Response(t, { status: r.status, headers: r.headers }); };
  const r = await una(corpo), v = r.ok ? await r.clone().json() : null;
  return typeof v?.continua === 'string' ? una({ ...corpo, continua: v.continua }) : r;
}
