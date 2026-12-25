import { ErroreApi, aggiungiInvito, autentica, elencaInviti, leggiJson, rotta, togliInvito } from '@/server/contesto';

async function soloProprietario(req: Request) {
  const u = await autentica(req);
  if (!u.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  return u;
}
async function email(req: Request) {
  const v = (await leggiJson(req, 2_000))?.email;
  const e = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(e) || e.length > 254) throw new ErroreApi(400, 'formato', 'L’indirizzo email non è valido.');
  return e;
}

/** Chi può registrarsi. Il proprietario non compare: non si può togliere da solo. */
export const GET = rotta(async (req) => {
  await soloProprietario(req);
  return Response.json({ inviti: await elencaInviti() });
});
export const POST = rotta(async (req) => {
  await soloProprietario(req);
  await aggiungiInvito(await email(req));
  return Response.json({ inviti: await elencaInviti() });
});
export const DELETE = rotta(async (req) => {
  await soloProprietario(req);
  await togliInvito(await email(req));
  return Response.json({ inviti: await elencaInviti() });
});
