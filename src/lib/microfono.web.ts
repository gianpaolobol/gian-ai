import { useEffect, useMemo } from 'react';
import { NON_DISPONIBILE, SENZA_PERMESSO } from './microfono-testi';
import type { Microfono, Presa } from './microfono';

const ATTESA_STOP_MS = 3_000;
const MUTO_MS = 1_500;
const PASSO_MS = 100;

type Sessione = {
  flusso: MediaStream; registratore: MediaRecorder; pezzi: Blob[]; finita: Promise<void>; livelli: number[];
  libera: () => void;
};

/**
 * Registrazione nel browser, scritta per iPhone. Il registratore di expo-audio 58 sul web chiede il microfono due volte
 * a ogni uso, resta in attesa per sempre se iOS lo interrompe, lascia la traccia accesa se si annulla durante l'avvio
 * e segna silenzio quando il misuratore del volume si ferma.
 */
let contesto: AudioContext | null = null;
/** Il misuratore si sveglia dove possibile; se non riparte se ne crea uno nuovo. Senza misura si registra lo stesso. */
async function sveglia(): Promise<AudioContext | null> {
  const prova = async (c: AudioContext) => {
    if (c.state !== 'running') await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 300))]);
    return c.state === 'running';
  };
  try {
    if (contesto && contesto.state !== 'closed' && (await prova(contesto))) return contesto;
    contesto?.close().catch(() => {});
    contesto = new AudioContext();
    return (await prova(contesto)) ? contesto : null;
  } catch { return null; }
}

function misuratore(flusso: MediaStream, c: AudioContext | null): { livello: () => number | undefined; stacca: () => void } {
  if (!c) return { livello: () => undefined, stacca: () => {} };
  try {
    const sorgente = c.createMediaStreamSource(flusso), analisi = c.createAnalyser();
    analisi.fftSize = 2048; sorgente.connect(analisi);
    const campioni = new Float32Array(analisi.fftSize);
    let ultimo = -1;
    return {
      livello: () => {
        // Se il tempo del misuratore non avanza il valore non vuol dire silenzio: vuol dire che è fermo.
        if (c.state !== 'running' || c.currentTime === ultimo) return undefined;
        ultimo = c.currentTime;
        analisi.getFloatTimeDomainData(campioni);
        let somma = 0;
        for (const x of campioni) somma += x * x;
        return somma ? 10 * Math.log10(somma / campioni.length) : -160;
      },
      stacca: () => { sorgente.disconnect(); analisi.disconnect(); },
    };
  } catch { return { livello: () => undefined, stacca: () => {} }; }
}

/** Con lo schermo spento iOS toglie il microfono: mentre si registra il telefono resta sveglio, dove il browser lo permette. */
async function vegliaSchermo(): Promise<() => void> {
  try { const v = await (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen'); return () => { v?.release().catch(() => {}); }; } catch { return () => {}; }
}

const spegni = (f: MediaStream) => f.getTracks().forEach((t) => t.stop());

export function creaMicrofono(): Microfono {
  let giro = 0;
  let sessione: Sessione | null = null;
  let misura: number | undefined;

  const chiudi = async (): Promise<Presa> => {
    const s = sessione;
    if (!s) return { uri: null, livelli: [] };
    sessione = null; misura = undefined;
    try { if (s.registratore.state !== 'inactive') s.registratore.stop(); } catch { /* già fermo */ }
    await Promise.race([s.finita, new Promise<void>((r) => setTimeout(r, ATTESA_STOP_MS))]);
    s.libera();
    const audio = new Blob(s.pezzi, { type: s.pezzi[0]?.type || s.registratore.mimeType });
    return { uri: audio.size ? URL.createObjectURL(audio) : null, livelli: s.livelli };
  };
  const annulla = async () => {
    giro++;
    const { uri } = await chiudi();
    if (uri) URL.revokeObjectURL(uri);
  };

  return {
    livello: () => misura,
    annulla,
    ferma: () => { giro++; return chiudi(); },
    async avvia(interrotto) {
      if (sessione) await annulla();
      const mio = ++giro;
      let flusso: MediaStream;
      // Una richiesta sola: è questa a far comparire la domanda del permesso.
      try { flusso = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) {
        if (mio !== giro) return false;
        const nome = (e as { name?: string })?.name;
        throw new Error(nome === 'NotAllowedError' || nome === 'SecurityError' ? SENZA_PERMESSO : NON_DISPONIBILE);
      }
      if (mio !== giro) { spegni(flusso); return false; }
      const c = await sveglia();
      if (mio !== giro) { spegni(flusso); return false; }

      const { livello, stacca } = misuratore(flusso, c);
      try {
        const registratore = new MediaRecorder(flusso, { ...(MediaRecorder.isTypeSupported('audio/webm') ? { mimeType: 'audio/webm' } : {}), audioBitsPerSecond: 48_000 });
        const pezzi: Blob[] = [], livelli: number[] = [];
        registratore.addEventListener('dataavailable', (e) => { if (e.data.size) pezzi.push(e.data); });
        const finita = new Promise<void>((r) => { registratore.addEventListener('stop', () => r()); });
        const traccia = flusso.getAudioTracks()[0];
        let muta: ReturnType<typeof setTimeout> | undefined, avvisato = false;
        const avvisa = () => { if (!avvisato && sessione?.flusso === flusso) { avvisato = true; interrotto?.(); } };
        const ammutolita = () => { clearTimeout(muta); muta = setTimeout(avvisa, MUTO_MS); };
        const tornata = () => clearTimeout(muta);
        // iOS toglie il microfono per una telefonata, Siri o il passaggio a un'altra app.
        traccia?.addEventListener('ended', avvisa);
        traccia?.addEventListener('mute', ammutolita);
        traccia?.addEventListener('unmute', tornata);
        finita.then(avvisa);
        registratore.start();
        const orologio = setInterval(() => { misura = livello(); if (misura !== undefined) livelli.push(misura); }, PASSO_MS);
        const veglia = vegliaSchermo();
        const libera = () => {
          veglia.then((basta) => basta());
          clearInterval(orologio); clearTimeout(muta); stacca();
          traccia?.removeEventListener('ended', avvisa); traccia?.removeEventListener('mute', ammutolita); traccia?.removeEventListener('unmute', tornata);
          spegni(flusso);
        };
        sessione = { flusso, registratore, pezzi, finita, livelli, libera };
      } catch { stacca(); spegni(flusso); throw new Error(NON_DISPONIBILE); }
      return true;
    },
  };
}

export function useMicrofono(): Microfono {
  const microfono = useMemo(creaMicrofono, []);
  useEffect(() => () => { microfono.annulla().catch(() => {}); }, [microfono]);
  return microfono;
}
