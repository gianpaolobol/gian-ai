import { identita } from "./identita";
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErroreRete } from './api';
import { haParlato } from './ascolto';
import { scarta, trascrivi, zitto } from './audio';
import { useMicrofono } from './microfono';

export type FaseDettatura = 'spenta' | 'avvio' | 'ascolto' | 'trascrive';
/** Sotto questa durata è un tocco per sbaglio: non si spende una trascrizione. */
const MINIMO_MS = 500;

/** Dettatura nella casella di testo: un tocco avvia, un tocco ferma e restituisce il testo. */
export function useDettatura(memoria: boolean) {
  const microfono = useMicrofono();
  const chi = useRef(identita()).current;
  const [fase, setFase] = useState<FaseDettatura>('spenta');
  /** Registrazione non ancora trascritta per un errore: si può riprovare senza ripetere. */
  const [sospesa, setSospesa] = useState<string | null>(null);
  const tenuta = useRef<string | null>(null);
  const partenza = useRef(0);
  const attuale = useRef<FaseDettatura>('spenta');
  /** Cambia quando si annulla: ciò che era in corso non deve più produrre testo. */
  const giro = useRef(0);
  const vai = (f: FaseDettatura) => { attuale.current = f; setFase(f); };
  const tieni = useCallback((uri: string | null) => {
    if (tenuta.current !== uri) scarta(tenuta.current);
    tenuta.current = uri; setSospesa(uri);
  }, []);

  /** `interrotta`: il telefono ha tolto il microfono; ciò che è stato detto fin lì si può ancora trascrivere. */
  const inizia = useCallback(async (interrotta?: () => void, sfondo = false) => {
    if (attuale.current !== 'spenta') return;
    const mio = ++giro.current;
    vai('avvio'); zitto(); tieni(null);
    try {
      if (!(await microfono.avvia(() => { if (mio === giro.current) interrotta?.(); }, sfondo)) || mio !== giro.current) return;
      partenza.current = Date.now();
      vai('ascolto');
    } catch (e) { if (mio !== giro.current) return; vai('spenta'); throw e; }
  }, [microfono, tieni]);

  const leggi = useCallback(async (uri: string, mio: number): Promise<string | null> => {
    if (chi.signal.aborted) { scarta(uri); return null; }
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
  }, [memoria, tieni, chi]);

  /** Ferma e trascrive. Restituisce null se nel frattempo è stata annullata. */
  const ferma = useCallback(async (): Promise<string | null> => {
    if (attuale.current !== 'ascolto') return null;
    const mio = giro.current;
    const breve = Date.now() - partenza.current < MINIMO_MS;
    vai('trascrive');
    try {
      const { uri, livelli, misuraIncompleta } = await microfono.ferma();
      if (breve || !uri) { scarta(uri); throw new Error('Troppo breve: tocca il microfono, parla e tocca di nuovo.'); }
      if (mio !== giro.current) { scarta(uri); return null; }
      // Misurazione sospesa a schermo bloccato. Conserva localmente la presa
      // dubbia senza trascriverla o spedirla finché la persona non conferma.
      if (misuraIncompleta && (livelli.length < 5 || !haParlato(livelli))) {
        tieni(uri);
        throw new Error('Misura del volume interrotta. Tocca Riprova per trascrivere la registrazione o scartala.');
      }
      // Sul silenzio Whisper inventa frasi come «Grazie»: non si manda.
      if (!haParlato(livelli)) { scarta(uri); throw new Error('Non ho sentito nulla. Controlla il microfono e riprova.'); }
      tieni(uri);
      return await leggi(uri, mio);
    } catch (e) {
      if (mio === giro.current) throw e;
      return null;
    } finally { if (mio === giro.current) vai('spenta'); }
  }, [microfono, leggi, tieni]);

  const riprova = useCallback(async (): Promise<string | null> => {
    if (attuale.current !== 'spenta' || !tenuta.current) return null;
    const mio = ++giro.current;
    vai('trascrive');
    try { return await leggi(tenuta.current, mio); } finally { if (mio === giro.current) vai('spenta'); }
  }, [leggi]);

  /** Smette di aspettare la trascrizione senza perdere la registrazione: si riprende con Riprova. */
  const lascia = useCallback(() => { if (attuale.current === 'trascrive' && tenuta.current) { giro.current++; vai('spenta'); } }, []);
  const annulla = useCallback(() => {
    giro.current++; tieni(null);
    if (attuale.current !== 'spenta') vai('spenta');
    microfono.annulla().catch(() => {});
  }, [microfono, tieni]);
  useEffect(() => () => { giro.current++; scarta(tenuta.current); }, []);

  return { fase, sospesa: sospesa !== null, livello: microfono.livello, inizia, ferma, riprova, lascia, annulla };
}
