import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avviso, Bottone, Testo } from '@/components/Base';
import { Icona } from '@/components/Icona';
import { Sfera, type FaseSfera } from '@/components/Sfera';
import { ErroreRete, SEGNO_MEMORIA, chiedi, consultaGithub, etichetta, leggiAccount, type Messaggio } from '@/lib/api';
import { altezza, creaAscolto } from '@/lib/ascolto';
import { parla, sblocca, scarta, trascrivi, zitto } from '@/lib/audio';
import { useMicrofono } from '@/lib/microfono';
import { VOCE_DA_CHIEDERE } from '@/lib/consenso';
import { preparaConversazione, salvaMessaggio } from '@/lib/cronologia';
import { aggiungiRicordi, comandoRicorda } from '@/lib/ricordi';
import { identita } from '@/lib/identita';
import { useStato } from '@/lib/stato';
import { colori } from '@/lib/tema';

const GUIDA: Record<FaseSfera, string> = {
  riposo: 'Tocca la sfera e parla',
  ascolto: 'Ti ascolto. Tocca quando hai finito',
  pensa: 'Un attimo…',
  parla: 'Tocca per rispondere subito',
};
const MASSIMO_MS = 180_000;

export default function Voce() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const { preferenze, account, permetti } = useStato();
  const [chiede, setChiede] = useState(false);
  const consenti = async () => { setErrore(''); try { await permetti(['voce']); setChiede(false); } catch { setErrore('Scelta non salvata. Riprova.'); } };
  const microfono = useMicrofono();
  const [volume, setVolume] = useState(0);
  const [fase, setFase] = useState<FaseSfera>('riposo');
  const [scambi, setScambi] = useState<Messaggio[]>([]);
  const [errore, setErrore] = useState('');
  const [chi] = useState(identita);
  const viva = useRef(true);
  /** Un avvio o una chiusura alla volta: tocco, pausa e interruzione possono arrivare insieme. */
  const occupato = useRef(false);
  const orecchio = useRef(creaAscolto(0));
  /** Dopo ogni risposta si torna ad ascoltare da soli, finché qualcuno parla. */
  const continua = useRef(false);
  const conversazione = useRef<string | null>(null);
  const repo = useRef<string | null>(null);
  const controllo = useRef<AbortController | null>(null);
  const personale = Boolean(account?.vocePersonale && preferenze.vocePersonale);

  useEffect(() => {
    viva.current = true;
    const ferma = () => { viva.current = false; continua.current = false; controllo.current?.abort(); zitto(); };
    chi.signal.addEventListener('abort', ferma);
    return () => { chi.signal.removeEventListener('abort', ferma); ferma(); };
  }, [chi]);

  const inizia = useCallback(async () => {
    if (occupato.current) return;
    occupato.current = true;
    setErrore('');
    try {
      const partito = await microfono.avvia(() => fine.current());
      if (!partito || !viva.current) return;
      orecchio.current = creaAscolto(Date.now());
      setFase('ascolto');
    } catch (e) {
      continua.current = false;
      if (viva.current) { setFase('riposo'); setErrore(e instanceof Error ? e.message : 'Il microfono non è disponibile.'); }
    } finally { occupato.current = false; }
  }, [microfono]);

  /** Nessuno parla: si spegne il microfono senza spendere una trascrizione. */
  const smetti = useCallback(async () => {
    continua.current = false;
    await microfono.annulla();
    if (viva.current) setFase('riposo');
  }, [microfono]);

  const concludi = useCallback(async () => {
    if (occupato.current) return;
    occupato.current = true;
    setFase('pensa');
    const c = new AbortController();
    controllo.current = c;
    try {
      const { uri } = await microfono.ferma().finally(() => { occupato.current = false; });
      if (!uri) throw new Error('Non ho sentito nulla. Riprova.');
      if (!viva.current) { scarta(uri); return; }
      const domanda: Messaggio = { ruolo: 'user', testo: await trascrivi(uri, preferenze.memoria).finally(() => scarta(uri)) };
      if (!viva.current) return;
      const finora = [...scambi, domanda];
      setScambi(finora);
      const ordine = comandoRicorda(domanda.testo);
      if (ordine) {
        const nuovo = await aggiungiRicordi(ordine.tipo, ordine.testo);
        const detto = nuovo ? `Va bene, me lo ricordo: ${ordine.testo}` : 'Questo lo ricordavo già.';
        setScambi([...finora, { ruolo: 'assistant', testo: detto, modello: SEGNO_MEMORIA }]);
        setFase('parla');
        if (!viva.current) return;
        await parla(detto, personale);
        if (viva.current) { if (continua.current) inizia(); else setFase('riposo'); }
        return;
      }
      const letto = account?.github ? await consultaGithub(finora, repo.current, c.signal) : null;
      if (letto) repo.current = letto.repo;
      if (!viva.current) return;
      const r = await chiedi(finora, { fonti: letto?.lettura.fonti, memoria: preferenze.memoria, vocale: true, signal: c.signal });
      if (!viva.current) return;
      const risposta: Messaggio = { ruolo: 'assistant', testo: r.testo, prova: r.prova, modello: etichetta(r, letto?.repo) };
      setScambi([...finora, risposta]);
      // Lo scambio si ritrova tra le chat. Se il salvataggio fallisce la conversazione continua.
      (async () => {
        conversazione.current = await preparaConversazione(conversazione.current, domanda.testo);
        if (!viva.current) return;
        await salvaMessaggio(conversazione.current, domanda);
        if (!viva.current) return;
        await salvaMessaggio(conversazione.current, risposta);
      })().catch(() => { if (viva.current) setErrore('Risposta non salvata nella cronologia.'); });
      setFase('parla');
      await parla(r.testo, personale);
      if (viva.current && continua.current) { inizia(); return; }
    } catch (e) {
      continua.current = false;
      if (viva.current && e instanceof ErroreRete && e.codice === 'consenso_voce') setChiede(true); else if (viva.current && !c.signal.aborted) setErrore(e instanceof Error ? e.message : 'Qualcosa non ha funzionato. Riprova.');
    }
    if (viva.current) setFase('riposo');
  }, [microfono, scambi, preferenze.memoria, account?.github, personale, inizia]);

  const fine = useRef(concludi);
  fine.current = concludi;
  // Fine automatica: dopo una pausa, al minuto, o se nessuno parla.
  useEffect(() => {
    if (fase !== 'ascolto') return;
    const da = Date.now();
    const t = setInterval(() => {
      const db = microfono.livello();
      setVolume(altezza(db));
      const esito = db === undefined ? 'continua' : orecchio.current.senti(db, Date.now());
      if (esito === 'silenzio') { clearInterval(t); smetti(); }
      else if (esito === 'finito' || Date.now() - da > MASSIMO_MS) { clearInterval(t); fine.current(); }
    }, 120);
    return () => clearInterval(t);
  }, [fase, microfono, smetti]);

  /** Account non ancora arrivato = nessun permesso: il microfono non si accende. */
  const avvia = async () => {
    sblocca();
    const conto = account ?? await leggiAccount().catch(() => null);
    if (!viva.current) return;
    if (!conto?.permessi.includes('voce')) { setChiede(true); return; }
    continua.current = true; inizia();
  };
  const tocca = () => {
    if (fase === 'riposo') void avvia();
    else if (fase === 'ascolto') concludi();
    else if (fase === 'parla') zitto();
  };
  const livello = fase === 'ascolto' ? volume : 0;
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
        {chiede ? <><Testo>{VOCE_DA_CHIEDERE}</Testo><Bottone testo="Va bene, trascrivi" variante="linea" onPress={consenti} /></> : null}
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
