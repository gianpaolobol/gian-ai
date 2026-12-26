import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';

/** App installata: il file passa dalla cartella temporanea e si apre «Condividi». */
export async function consegna(nome: string, dati: Uint8Array, _tipo: string): Promise<void> {
  const f = new File(Paths.cache, nome);
  if (f.exists) f.delete();
  f.create(); f.write(dati);
  await Share.share({ url: f.uri });
}
