import { MODELLO_API, nienteAltriSiti, rottaApi, soloChiave } from '@/server/esterna';

/** I programmi la leggono per provare il collegamento: non consuma richieste. */
export const GET = rottaApi(async (req) => { await soloChiave(req); return Response.json({ object: 'list', data: [{ id: MODELLO_API, object: 'model', created: 1_798_329_600, owned_by: 'gian-ai', input_modalities: ['text'], output_modalities: ['text'] }] }); });
export const OPTIONS = nienteAltriSiti;
