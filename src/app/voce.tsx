import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avviso, Bottone, Testo } from '@/components/Base';
import { Icona } from '@/components/Icona';
import { Sfera, type FaseSfera } from '@/components/Sfera';
import { SEGNO_MEMORIA, chiedi, consultaGithub, etichetta, type Messaggio } from '@/lib/api';
import { parla, REGISTRAZIONE, sblocca, trascrivi, zitto } from '@/lib/audio';
import { preparaConversazione, salvaMessaggio } from '@/lib/cronologia';
import { aggiungiRicordi, comandoRicorda } from '@/lib/ricordi';
import { useStato } from '@/lib/stato';
import { colori } from '@/lib/tema';

const GUIDA: Record<FaseSfera, string> = {
  riposo: 'Tocca la sfera e parla',
  ascolto: 'Ti ascolto. Tocca quando hai finito',
  pensa: 'Un attimo…',
  parla: 'Tocca per interrompere',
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
  const ultimoSuono = useRef<number | null>(null);
  const conversazione = useRef<string | null>(null);
  const repo = useRef<string | null>(null);
  const controllo = useRef<AbortController | null>(null);
  const personale = Boolean(account?.vocePersonale && preferenze.vocePersonale);

  useEffect(() => {
    viva.current = true;
    return () => { viva.current = false; controllo.current?.abort(); zitto(); };
  }, []);

  const inizia = async () => {
    setErrore('');
    sblocca();
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) { setErrore('Per parlare serve il permesso del microfono. Attivalo nelle impostazioni del dispositivo.'); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await registratore.prepareToRecordAsync();
      ultimoSuono.current = null;
      registratore.record();
      setFase('ascolto');
    } catch { setErrore('Il microfono non è disponibile.'); }
  };

  const concludi = useCallback(async () => {
    setFase('pensa');
    const c = new AbortController();
    controllo.current = c;
    try {
      await registratore.stop();
      if (!registratore.uri) throw new Error('Non ho sentito nulla. Riprova.');
      const domanda: Messaggio = { ruolo: 'user', testo: await trascrivi(registratore.uri) };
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
        if (viva.current) setFase('riposo');
        return;
      }
      const letto = account?.github ? await consultaGithub(finora, repo.current, c.signal) : null;
      if (letto) repo.current = letto.repo;
      const r = await chiedi(finora, { consensoDati: preferenze.consensoDati, fonti: letto?.lettura.fonti, memoria: preferenze.memoria, vocale: true, signal: c.signal });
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
    } catch (e) {
      if (viva.current && !c.signal.aborted) setErrore(e instanceof Error ? e.message : 'Qualcosa non ha funzionato. Riprova.');
    }
    if (viva.current) setFase('riposo');
  }, [registratore, scambi, preferenze.consensoDati, preferenze.memoria, account?.github, personale]);

  // Fine automatica: dopo una pausa di silenzio o al minuto.
  const { metering, durationMillis } = stato;
  useEffect(() => {
    if (fase !== 'ascolto') return;
    const adesso = Date.now();
    if (metering !== undefined && metering > -32) ultimoSuono.current = adesso;
    const silenzio = metering !== undefined && ultimoSuono.current !== null && adesso - ultimoSuono.current > 1_800;
    if (silenzio || durationMillis > MASSIMO_MS) concludi();
  }, [metering, durationMillis, fase, concludi]);

  const tocca = () => { if (fase === 'riposo') inizia(); else if (fase === 'ascolto') concludi(); else if (fase === 'parla') zitto(); };
  const livello = fase === 'ascolto' && metering !== undefined ? Math.min(1, Math.max(0, (metering + 50) / 45)) : 0;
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
      <Testo tipo="nota" style={{ textAlign: 'center', padding: 14, fontSize: 13 }}>
        La domanda viene trascritta da Groq. {personale ? 'Risponde una voce sintetica, ricreata da quella di Gian.' : 'Risponde la voce sintetica del dispositivo.'}
      </Testo>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  chiudi: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  testi: { paddingHorizontal: 24, gap: 12, width: '100%', maxWidth: 620, alignSelf: 'center' },
});
