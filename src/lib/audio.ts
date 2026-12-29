import { identita, verifica } from './identita';
import { createAudioPlayer, RecordingPresets, setAudioModeAsync, type RecordingOptions } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';
import { chiama } from './api';

/** Voce parlata: mono e leggera, così un minuto resta ben sotto il limite di caricamento. */
export const REGISTRAZIONE: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 48_000, isMeteringEnabled: true,
};

/** `memoria`: il server può usare i nomi propri dei ricordi per scriverli giusti. */
export async function trascrivi(uri: string, memoria: boolean): Promise<string> {
  const chi = identita();
  let corpo: Blob | Uint8Array<ArrayBuffer>;
  let tipo = 'audio/mp4';
  if (Platform.OS === 'web') {
    corpo = await (await fetch(uri)).blob();
    tipo = (corpo as Blob).type || 'audio/webm';
  } else {
    corpo = (await new File(uri).bytes()) as Uint8Array<ArrayBuffer>;
  }
  verifica(chi);
  return (await (await chiama(`trascrivi?memoria=${memoria ? 1 : 0}`, { body: corpo, tipo, attesa: 180_000 })).json()).testo;
}

/** La registrazione si butta solo quando non serve più: se la rete cade si può riprovare senza ripetere. */
export function scarta(uri: string | null) {
  if (!uri) return;
  try { if (Platform.OS === 'web') URL.revokeObjectURL(uri); else new File(uri).delete(); } catch { /* già eliminata */ }
}

/** Safari su iPhone parla solo se la voce è stata avviata almeno una volta da un tocco. */
export function sblocca() { if (Platform.OS === 'web') Speech.speak(' ', { language: 'it-IT', volume: 0 }); }

let generazione = 0;
let ferma: (() => void) | null = null;
export function zitto() { generazione++; ferma?.(); ferma = null; }

function dispositivo(testo: string): Promise<void> {
  return new Promise((fine) => {
    // alcuni browser non segnalano la fine: scadenza proporzionale al testo
    const scadenza = setTimeout(fine, 4_000 + testo.length * 110);
    const chiudi = () => { clearTimeout(scadenza); fine(); };
    ferma = () => { Speech.stop(); chiudi(); };
    Speech.speak(testo, { language: 'it-IT', onDone: chiudi, onStopped: chiudi, onError: chiudi });
  });
}

function riproduci(uri: string, pulisci: () => void): Promise<void> {
  return new Promise((fine) => {
    const lettore = createAudioPlayer({ uri });
    let chiuso = false;
    const chiudi = () => { if (chiuso) return; chiuso = true; ascolto.remove(); lettore.remove(); pulisci(); fine(); };
    const ascolto = lettore.addListener('playbackStatusUpdate', (st) => { if (st.didJustFinish) chiudi(); });
    ferma = chiudi;
    lettore.play();
  });
}

/** Legge il testo. Prova la voce personale se richiesta, altrimenti quella del dispositivo. */
export async function parla(testo: string, personale: boolean): Promise<'personale' | 'dispositivo'> {
  zitto();
  const mia = generazione, chi = identita();
  await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  if (chi.signal.aborted || mia !== generazione) return 'dispositivo';
  // La sintesi personale accetta fino a 1200 caratteri. Evitare letture troncate.
  if (personale && testo.length <= 1200) {
    try {
      const audio = await (await chiama('voce', { body: JSON.stringify({ testo }) })).arrayBuffer();
      if (chi.signal.aborted || mia !== generazione) return 'dispositivo';
      if (Platform.OS === 'web') {
        const uri = URL.createObjectURL(new Blob([audio], { type: 'audio/wav' }));
        await riproduci(uri, () => URL.revokeObjectURL(uri));
      } else {
        const file = new File(Paths.cache, `risposta-${Date.now()}.wav`);
        file.write(new Uint8Array(audio));
        await riproduci(file.uri, () => file.delete());
      }
      return 'personale';
    } catch { /* il computer di casa può essere spento */ }
  }
  if (!chi.signal.aborted && mia === generazione) await dispositivo(testo);
  return 'dispositivo';
}
