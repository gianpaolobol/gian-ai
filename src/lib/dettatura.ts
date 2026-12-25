import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { REGISTRAZIONE, trascrivi, zitto } from './audio';

export type FaseDettatura = 'spenta' | 'avvio' | 'ascolto' | 'trascrive';
/** Due minuti restano ben sotto il limite di caricamento del server. */
export const MASSIMO_DETTATURA_MS = 120_000;

/** Dettatura nella casella di testo: un tocco avvia, un tocco ferma e restituisce il testo. */
export function useDettatura() {
  const registratore = useAudioRecorder(REGISTRAZIONE);
  const [fase, setFase] = useState<FaseDettatura>('spenta');
  const attuale = useRef<FaseDettatura>('spenta');
  /** Cambia quando si annulla: ciò che era in corso non deve più produrre testo. */
  const giro = useRef(0);
  const vai = (f: FaseDettatura) => { attuale.current = f; setFase(f); };

  const spegni = useCallback(async () => {
    try { await registratore.stop(); } catch { /* già ferma o già liberata */ }
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
  }, [registratore]);

  const inizia = useCallback(async () => {
    if (attuale.current !== 'spenta') return;
    const mio = ++giro.current;
    vai('avvio'); zitto();
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (mio !== giro.current) return;
      if (!granted) throw new Error('Per parlare serve il permesso del microfono. Attivalo nelle impostazioni del dispositivo.');
      try {
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await registratore.prepareToRecordAsync();
        if (mio !== giro.current) { await spegni(); return; }
        registratore.record();
      } catch { throw new Error('Il microfono non è disponibile.'); }
      vai('ascolto');
    } catch (e) { if (mio === giro.current) vai('spenta'); throw e; }
  }, [registratore, spegni]);

  /** Ferma e trascrive. Restituisce null se nel frattempo è stata annullata. */
  const ferma = useCallback(async (): Promise<string | null> => {
    if (attuale.current !== 'ascolto') return null;
    const mio = giro.current;
    vai('trascrive');
    try {
      await spegni();
      if (!registratore.uri) throw new Error('Non ho sentito nulla. Riprova.');
      const testo = await trascrivi(registratore.uri);
      return mio === giro.current ? testo : null;
    } catch (e) {
      if (mio === giro.current) throw e;
      return null;
    } finally { if (mio === giro.current) vai('spenta'); }
  }, [registratore, spegni]);

  const annulla = useCallback(() => {
    if (attuale.current === 'spenta') return;
    const registrava = attuale.current === 'ascolto';
    giro.current++; vai('spenta');
    if (registrava) spegni();
  }, [spegni]);
  useEffect(() => () => { giro.current++; }, []);

  return { fase, inizia, ferma, annulla };
}
