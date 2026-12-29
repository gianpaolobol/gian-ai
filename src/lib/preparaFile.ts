import { consegna } from './file';
import { verifica, type Identita } from './identita';

/** Conserva il proprietario iniziale anche se la generazione del documento dura diversi secondi. */
export async function preparaFile(chi: Identita, prepara: () => Promise<[string, Uint8Array, string]>) {
  verifica(chi);
  const file = await prepara();
  verifica(chi);
  await consegna(...file, chi);
}
