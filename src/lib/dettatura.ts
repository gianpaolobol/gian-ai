import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, type AudioRecorder } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErroreRete } from './api';
import { haParlato } from './ascolto';
import { REGISTRAZIONE, scarta, trascrivi, zitto } from './audio';

export type FaseDettatura = 'spenta' | 'avvio' | 'ascolto' | 'trascrive';
/** Due minuti restano ben sotto il limite di caricamento del server. */
export const MASSIMO_DETTATURA_MS = 120_000;
/** Sotto questa durata è un tocco per sbaglio: non si spende una trascrizione. */
const MINIMO_MS = 500;

/** Dettatura nella casella di testo: un tocco avvia, un tocco ferma e restituisce il testo. */
export function useDettatura(memoria: boolean) {
  const registratore = useAudioRecorder(REGISTRAZIONE);
  const [fase, setFase] = useState<FaseDettatura>('spenta');
  /** Registrazione non ancora trascritta per un errore: si può riprovare senza ripetere. */
  const [sospesa, setSospesa] = useState<string | null>(null);
  const tenuta = useRef<string | null>(null);
  const partenza = useRef(0);
  const livelli = useRef<number[]>([]);
  const onLivello = useCallback((db: number) => { livelli.current.push(db); }, []);
  const attuale = useRef<FaseDettatura>('spenta');
  /** Cambia quando si annulla: ciò che era in corso non deve più produrre testo. */
  const giro = useRef(0);
  const vai = (f: FaseDettatura) => { attuale.current = f; setFase(f); };
  const tieni = useCallback((uri: string | null) => {
    if (tenuta.current !== uri) scarta(tenuta.current);
    tenuta.current = uri; setSospesa(uri);
  }, []);

  const spegni = useCallback(async () => {
    try { await registratore.stop(); } catch { /* già ferma o già liberata */ }
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
  }, [registratore]);

  const inizia = useCallback(async () => {
    if (attuale.current !== 'spenta') return;
    const mio = ++giro.current;
    vai('avvio'); zitto(); tieni(null);
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (mio !== giro.current) return;
      if (!granted) throw new Error('Per parlare serve il permesso del microfono. Attivalo nelle impostazioni del dispositivo.');
      try {
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await registratore.prepareToRecordAsync();
        if (mio !== giro.current) { await spegni(); return; }
        registratore.record();
        partenza.current = Date.now(); livelli.current = [];
      } catch { throw new Error('Il microfono non è disponibile.'); }
      vai('ascolto');
    } catch (e) { if (mio === giro.current) vai('spenta'); throw e; }
  }, [registratore, spegni, tieni]);

  const leggi = useCallback(async (uri: string, mio: number): Promise<string | null> => {
    try {
      const testo = await trascrivi(uri, memoria);
      if (mio !== giro.current) return null;
      tieni(null);
      return testo;
    } catch (e) {
      if (mio !== giro.current) return null;
      // Se non c'era voce riprovare non serve: si butta.
      if (e instanceof ErroreRete && (e.codice === 'vuoto' || e.codice === 'dimensione' || e.codice === 'formato')) tieni(null);
      throw e;
    }
  }, [memoria, tieni]);

  /** Ferma e trascrive. Restituisce null se nel frattempo è stata annullata. */
  const ferma = useCallback(async (): Promise<string | null> => {
    if (attuale.current !== 'ascolto') return null;
    const mio = giro.current;
    const breve = Date.now() - partenza.current < MINIMO_MS;
    vai('trascrive');
    try {
      await spegni();
      const uri = registratore.uri;
      if (breve || !uri) { scarta(uri); throw new Error('Troppo breve: tocca il microfono, parla e tocca di nuovo.'); }
      // Sul silenzio Whisper inventa frasi come «Grazie»: non si manda.
      if (!haParlato(livelli.current)) { scarta(uri); throw new Error('Non ho sentito nulla. Controlla il microfono e riprova.'); }
      if (mio !== giro.current) { scarta(uri); return null; }
      tieni(uri);
      return await leggi(uri, mio);
    } catch (e) {
      if (mio === giro.current) throw e;
      return null;
    } finally { if (mio === giro.current) vai('spenta'); }
  }, [registratore, spegni, leggi, tieni]);

  const riprova = useCallback(async (): Promise<string | null> => {
    if (attuale.current !== 'spenta' || !tenuta.current) return null;
    const mio = ++giro.current;
    vai('trascrive');
    try { return await leggi(tenuta.current, mio); } finally { if (mio === giro.current) vai('spenta'); }
  }, [leggi]);

  const annulla = useCallback(() => {
    const registrava = attuale.current === 'ascolto';
    giro.current++; tieni(null);
    if (attuale.current !== 'spenta') vai('spenta');
    if (registrava) spegni().then(() => scarta(registratore.uri));
  }, [registratore, spegni, tieni]);
  useEffect(() => () => { giro.current++; scarta(tenuta.current); }, []);

  return { fase, sospesa: sospesa !== null, registratore: registratore as AudioRecorder, onLivello, inizia, ferma, riprova, annulla };
}
