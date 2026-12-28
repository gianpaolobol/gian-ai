import { creaRepo, pubblica, statoPubblicazione } from '@/server/cantiere';
import { esigiGithub } from '@/server/connettore';
import { ErroreApi, autentica, conTurno, leggiJson, rotta } from '@/server/contesto';

/** Crea una repo o pubblica un sito. Nessuna AI chiama questa rotta: solo i tasti di approvazione. */
export const POST = rotta(async (req) => {
  const utente = await autentica(req); if (!utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  esigiGithub();
  const c = await leggiJson(req, 5_000);
  if (c?.azione === 'crea' && typeof c.nome === 'string') {
    // Senza una scelta esplicita la repo nasce privata.
    return conTurno(utente.id, async () => Response.json(await creaRepo(c.nome, typeof c.descrizione === 'string' ? c.descrizione.replace(/\s+/g, ' ').trim().slice(0, 200) : '', c.privata !== false)));
  }
  if (c?.azione === 'pubblica' && typeof c.repo === 'string') return conTurno(utente.id, async () => Response.json(await pubblica(c.repo)));
  if (c?.azione === 'stato' && typeof c.segno === 'string') return conTurno(utente.id, async () => Response.json(await statoPubblicazione(c.segno)));
  throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
});
