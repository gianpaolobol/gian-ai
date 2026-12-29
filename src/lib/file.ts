import { verifica, type Identita } from './identita';
import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';

/** App installata: il file passa dalla cartella temporanea e si apre «Condividi». */
export async function consegna(nome: string, dati: Uint8Array, _tipo: string, chi: Identita): Promise<void> {
  verifica(chi);
  const f = new File(Paths.cache, nome);
  if (f.exists) f.delete();
  f.create(); f.write(dati);
  verifica(chi);
  await Share.share({ url: f.uri });
}
