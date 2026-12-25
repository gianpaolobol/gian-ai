import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useEffect, useMemo } from 'react';
import { REGISTRAZIONE, scarta } from './audio';
import { NON_DISPONIBILE, SENZA_PERMESSO } from './microfono-testi';

/** Ciò che resta di una registrazione. `livelli` contiene solo misure affidabili: vuoto = volume non misurabile. */
export type Presa = { uri: string | null; livelli: number[] };
export type Microfono = {
  /** Vero se sta registrando, falso se nel frattempo è stato annullato. `interrotto`: il dispositivo ha tolto il microfono. */
  avvia(interrotto?: () => void): Promise<boolean>;
  /** Spegne e restituisce la registrazione. Non resta mai in attesa per sempre. */
  ferma(): Promise<Presa>;
  /** Spegne e butta, in qualunque momento, anche durante l'avvio. */
  annulla(): Promise<void>;
  /** Volume in dB, o undefined se non si può misurare. */
  livello(): number | undefined;
};

/** iOS e Android. Il sito usa `microfono.web.ts`. */
export function useMicrofono(): Microfono {
  const registratore = useAudioRecorder(REGISTRAZIONE);
  const microfono = useMemo<Microfono>(() => {
    let giro = 0, attivo = false, livelli: number[] = [];
    let orologio: ReturnType<typeof setInterval> | undefined;
    const livello = () => { try { return registratore.getStatus().metering; } catch { return undefined; } };
    const spegni = async () => {
      clearInterval(orologio); attivo = false;
      try { await registratore.stop(); } catch { /* già ferma o già liberata */ }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    };
    return {
      livello: () => (attivo ? livello() : undefined),
      async avvia(interrotto) {
        const mio = ++giro;
        if (attivo) await spegni();
        const { granted } = await requestRecordingPermissionsAsync();
        if (mio !== giro) return false;
        if (!granted) throw new Error(SENZA_PERMESSO);
        try {
          await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
          await registratore.prepareToRecordAsync();
          if (mio !== giro) { await spegni(); return false; }
          registratore.record();
        } catch { await spegni(); throw new Error(NON_DISPONIBILE); }
        livelli = []; attivo = true;
        let ferme = 0;
        orologio = setInterval(() => {
          const db = livello();
          if (db !== undefined) livelli.push(db);
          // Una telefonata ferma il registratore senza avvisare.
          ferme = registratore.isRecording ? 0 : ferme + 1;
          if (ferme === 8) { clearInterval(orologio); interrotto?.(); }
        }, 100);
        return true;
      },
      async ferma() { giro++; await spegni(); return { uri: registratore.uri, livelli }; },
      async annulla() { giro++; if (attivo) { await spegni(); scarta(registratore.uri); } },
    };
  }, [registratore]);
  useEffect(() => () => { microfono.annulla().catch(() => {}); }, [microfono]);
  return microfono;
}
