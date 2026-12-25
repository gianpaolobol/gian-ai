import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avviso, Bottone, Testo } from '@/components/Base';
import { Icona } from '@/components/Icona';
import { Sfera, type FaseSfera } from '@/components/Sfera';
import { SEGNO_MEMORIA, chiedi, consultaGithub, etichetta, type Messaggio } from '@/lib/api';
import { altezza, creaAscolto } from '@/lib/ascolto';
import { parla, REGISTRAZIONE, sblocca, scarta, trascrivi, zitto } from '@/lib/audio';
import { preparaConversazione, salvaMessaggio } from '@/lib/cronologia';
import { aggiungiRicordi, comandoRicorda } from '@/lib/ricordi';
import { useStato } from '@/lib/stato';
import { colori } from '@/lib/tema';

const GUIDA: Record<FaseSfera, string> = {
  riposo: 'Tocca la sfera e parla',
  ascolto: 'Ti ascolto. Tocca quando hai finito',
  pensa: 'Un attimo…',
  parla: 'Tocca per rispondere subito',
};
const MASSIMO_MS = 60_000;

export default function Voce() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { preferenze, account } = useStato();
  const registratore = useAudioRecorder(REGISTRAZIONE);
  const stato = useAudioRecorderState(registratore, 120);
  const [fase, setFase] = useState<FaseSfera>('riposo');
  const [scambi, setScambi] = useState<Messaggio[]>([]);
  const [errore, setErrore] = useState('');
  const viva = useRef(true);
  const orecchio = useRef(creaAscolto(0));
  /** Dopo ogni risposta si torna ad ascoltare da soli, finché qualcuno parla. */
  const continua = useRef(false);
  const conversazione = useRef<string | null>(null);
  const repo = useRef<string | null>(null);
  const controllo = useRef<AbortController | null>(null);
  const personale = Boolean(account?.vocePersonale && preferenze.vocePersonale);

  useEffect(() => {
    viva.current = true;
    return () => { viva.current = false; continua.current = false; controllo.current?.abort(); zitto(); };
  }, []);

  const inizia = useCallback(async () => {
    setErrore('');
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) { setFase('riposo'); setErrore('Per parlare serve il permesso del microfono. Attivalo nelle impostazioni del dispositivo.'); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await registratore.prepareToRecordAsync();
      if (!viva.current) { registratore.stop().catch(() => {}); return; }
      orecchio.current = creaAscolto(Date.now());
      registratore.record();
      setFase('ascolto');
    } catch { if (viva.current) { setFase('riposo'); setErrore('Il microfono non è disponibile.'); } }
  }, [registratore]);

  /** Nessuno parla: si spegne il microfono senza spendere una trascrizione. */
  const smetti = useCallback(async () => {
    continua.current = false;
    setFase('riposo');
    await registratore.stop().catch(() => {});
    scarta(registratore.uri);
  }, [registratore]);

  const concludi = useCallback(async () => {
    setFase('pensa');
    const c = new AbortController();
    controllo.current = c;
    try {
      await registratore.stop();
      if (!registratore.uri) throw new Error('Non ho sentito nulla. Riprova.');
      const domanda: Messaggio = { ruolo: 'user', testo: await trascrivi(registratore.uri, preferenze.memoria).finally(() => scarta(registratore.uri)) };
      if (!viva.current) return;
      const finora = [...scambi, domanda];
      setScambi(finora);
      const ordine = comandoRicorda(domanda.testo);
      if (ordine) {
        const nuovo = await aggiungiRicordi(ordine.tipo, ordine.testo);
        const detto = nuovo ? `Va bene, me lo ricordo: ${ordine.testo}` : 'Questo lo ricordavo già.';
        setScambi([...finora, { ruolo: 'assistant', testo: detto, modello: SEGNO_MEMORIA }]);
        setFase('parla');
        await parla(detto, personale);
        if (viva.current) { if (continua.current) inizia(); else setFase('riposo'); }
        return;
      }
      const letto = account?.github ? await consultaGithub(finora, repo.current, c.signal) : null;
      if (letto) repo.current = letto.repo;
      const r = await chiedi(finora, { fonti: letto?.lettura.fonti, memoria: preferenze.memoria, vocale: true, signal: c.signal });
      if (!viva.current) return;
      const risposta: Messaggio = { ruolo: 'assistant', testo: r.testo, modello: etichetta(r, letto?.repo) };
      setScambi([...finora, risposta]);
      // Lo scambio si ritrova tra le chat. Se il salvataggio fallisce la conversazione continua.
      (async () => {
        conversazione.current = await preparaConversazione(conversazione.current, domanda.testo);
        await salvaMessaggio(conversazione.current, domanda);
        await salvaMessaggio(conversazione.current, risposta);
      })().catch(() => { if (viva.current) setErrore('Risposta non salvata nella cronologia.'); });
      setFase('parla');
      await parla(r.testo, personale);
      if (viva.current && continua.current) { inizia(); return; }
    } catch (e) {
      continua.current = false;
      if (viva.current && !c.signal.aborted) setErrore(e instanceof Error ? e.message : 'Qualcosa non ha funzionato. Riprova.');
    }
    if (viva.current) setFase('riposo');
  }, [registratore, scambi, preferenze.memoria, account?.github, personale, inizia]);

  // Fine automatica: dopo una pausa, al minuto, o se nessuno parla.
  const { metering, durationMillis } = stato;
  useEffect(() => {
    if (fase !== 'ascolto') return;
    const esito = metering === undefined ? 'continua' : orecchio.current.senti(metering, Date.now());
    if (esito === 'silenzio') smetti();
    else if (esito === 'finito' || durationMillis > MASSIMO_MS) concludi();
  }, [metering, durationMillis, fase, concludi, smetti]);

  const tocca = () => {
    if (fase === 'riposo') { sblocca(); continua.current = true; inizia(); }
    else if (fase === 'ascolto') concludi();
    else if (fase === 'parla') zitto();
  };
  const livello = fase === 'ascolto' ? altezza(metering) : 0;
  const ultimi = scambi.slice(-2);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colori.nero }}>
      <Pressable role="button" aria-label="Torna alla chat" onPress={() => (router.canGoBack() ? router.back() : router.replace('/chat'))} style={s.chiudi}><Icona nome="chiudi" /></Pressable>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20 }}>
        <Pressable role="button" aria-label={GUIDA[fase]} disabled={fase === 'pensa'} onPress={tocca} style={{ borderRadius: 999 }}>
          <Sfera dimensione={Math.min(width * 0.82, height * 0.42, 380)} fase={fase} livello={livello} />
        </Pressable>
        <Testo tipo="medio" role="status" style={{ fontSize: 18 }}>{GUIDA[fase]}</Testo>
      </View>
      <ScrollView style={{ maxHeight: height * 0.32, flexGrow: 0 }} contentContainerStyle={s.testi}>
        {ultimi.map((m, i) => <Testo key={i} style={m.ruolo === 'user' ? { color: colori.tenue } : { fontSize: 18, lineHeight: 26 }}>{m.testo}</Testo>)}
        {errore ? <Avviso>{errore}</Avviso> : null}
        {errore.includes('scrivi') ? <Bottone testo="Scrivi invece" variante="linea" onPress={() => router.replace('/chat')} /> : null}
      </ScrollView>
      {personale ? <Testo tipo="nota" style={{ textAlign: 'center', padding: 14, fontSize: 13 }}>Voce sintetica, ricreata da quella di Gian</Testo> : <View style={{ height: 24 }} />}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  chiudi: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  testi: { paddingHorizontal: 24, gap: 12, width: '100%', maxWidth: 620, alignSelf: 'center' },
});
