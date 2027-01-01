import { domandaVideo, ErrorVideo, leggiVideo, linkVideo } from '@/lib/video-chat';
import { identita } from '@/lib/identita';
import { Progetti } from '@/components/Progetti';
import { FASI } from '@/lib/flusso';
import { CONSENSO_DA_CHIEDERE, DATI, VOCE_DA_CHIEDERE, WEB_DA_CHIEDERE, type Permesso } from '@/lib/consenso';
import { improntaFoto } from '@/lib/impronta';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Linking, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avviso, Bottone, Campo, Testo } from '@/components/Base';
import { Icona } from '@/components/Icona';
import { Markdown } from '@/components/Markdown';
import { Cantiere } from '@/components/Cantiere';
import { FileAllegato, Opera } from '@/components/Opera';
import { Onda } from '@/components/Onda';
import { Proposta } from '@/components/Proposta';
import { RicordiProposti } from '@/components/RicordiProposti';
import { Sfera } from '@/components/Sfera';
import { SEGNO_GITHUB, SEGNO_MEMORIA, TUTTI, aggiornaAbilita, ErroreRete, chiedi, consultaGithub, creaRepo, etichetta, inviaModifica, nomeRepo, preparaModifica, pubblicaRepo, repoDisponibili, statoPubblicazione, type Messaggio, type Repo, leggiAccount } from '@/lib/api';
import { allega, disponibile as allegatiDisponibili, perAI, scegliFile } from '@/lib/allegati';
import { parla, sblocca, zitto } from '@/lib/audio';
import { comandoCantiere, type Lavoro } from '@/lib/cantiere';
import { elencaConversazioni, eliminaConversazione, eliminaMessaggio, leggiMessaggi, perPeriodo, preparaConversazione, rinominaConversazione, salvaMessaggio, type Conversazione } from '@/lib/cronologia';
import { useDettatura } from '@/lib/dettatura';
import { DETTATURA_MS, TESTO_MAX } from '@/lib/limiti';
import { leggiProposta, type Modifica } from '@/lib/modifiche';
import { estraiPagina } from '@/pagina/formato';
import { baseDi, conAllegato, leggiAllegato, leggiOpere, type Allegato, type Base } from '@/lib/opere';
import { aggiungiRicordi, comandoRicorda, type RicordoProposto } from '@/lib/ricordi';
import { SCULTURA_IGNOTA, SCULTURA_SPENTA, FOTO_DA_CHIEDERE, comandoScultura, coperte, destinoFoto, domandeSullaFoto } from '@/lib/scultura-comando';
import { useStato } from '@/lib/stato';
import { caratteri, colori } from '@/lib/tema';

/** `repo` di una proposta riaperta arriva dal database, se il server l'aveva già controllata: altrimenti si legge ma non si approva. */
type Voce = Messaggio & { chiave: string; id?: number; repo?: string; /** ID della repo letta, solo per una risposta appena arrivata. */ letta?: number; /** Lavoro su GitHub da approvare. */ lavoro?: Lavoro; ricordi?: RicordoProposto[]; /** Arrivata adesso, non riaperta dalla cronologia. */ fresca?: boolean };
type Pannello = 'cronologia' | 'modelli' | 'rifai' | 'conversazione' | 'github' | 'progetti' | null;
const ATTITUDINI: Record<string, string> = { ragionamento: 'ragionamento', codice: 'codice', veloce: 'risposte rapide', scrittura: 'scrittura' };
/** Testo da leggere ad alta voce, senza i segni del markdown. */
const daLeggere = (t: string) => leggiProposta(leggiOpere(t).testo).testo.replace(/\n+Fonti: \[.*$/, '').replace(/```[\s\S]*?(```|$)/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, '').replace(/[*_`#>|]/g, ' ').replace(/[ \t]+/g, ' ').trim();
/** Il bordo del focus va sul riquadro arrotondato, non sul campo al suo interno. */
const INTERNO = Platform.OS === 'web' ? ({ dataSet: { interno: '1' } } as object) : {};
/** Riga aggiunta dal server in fondo alle risposte nate da una ricerca. */
const FONTI = /\n+Fonti: (?=\[[^\n]*$)/;
/** Quanti messaggi si disegnano all'apertura: gli altri si chiedono con un tasto. */
const VISIBILI = 20;
let contatore = 0;
const voce = (m: Messaggio & Partial<Voce>): Voce => ({ ...m, chiave: `m${++contatore}` });

// Il browser gestisce selezione, composizione e digitazione. La chat si aggiorna
// quando cambia il pulsante di invio o il conteggio sopra il limite.
function useBozza(allegato: Allegato | null) {
  const campo = useRef<ComponentRef<typeof TextInput>>(null);
  const testo = useRef('');
  const [video, setVideo] = useState('');
  const [nativo, setNativo] = useState('');
  const peso = useMemo(() => conAllegato('', allegato).length, [allegato]);
  const [stato, setStato] = useState<number | 'vuota' | 'pronta'>('vuota');

  const ultimoStato = useRef(stato);
  const aggiorna = useCallback((t: string) => {
    testo.current = t;
    if (Platform.OS === 'web') setVideo(linkVideo(t)?.url ?? '');
    const n = t.length + peso;
    const prossimo = n > TESTO_MAX ? n : /\S/.test(t) ? 'pronta' : 'vuota';
    if (prossimo !== ultimoStato.current) {
      ultimoStato.current = prossimo;
      setStato(prossimo);
    }
    if (Platform.OS !== 'web') setNativo(t);
  }, [peso]);
  useLayoutEffect(() => aggiorna(testo.current), [aggiorna]);

  // Dettatura, allegati e invio possono cambiare il testo anche a campo smontato.
  const imposta = (t: string) => {
    aggiorna(t);
    if (Platform.OS === 'web' && campo.current) {
      (campo.current as unknown as HTMLTextAreaElement).value = t;
    }
  };
  return {
    video, testo, stato, aggiorna, imposta,
    ingresso: Platform.OS === 'web' ? { ref: campo, defaultValue: testo.current } : { value: nativo },
  };
}

export default function Chat() {
  const router = useRouter();
  const larghezza = useWindowDimensions().width, larga = larghezza >= 900, margini = useSafeAreaInsets();
  const { preferenze, imposta, account, permetti } = useStato();
  const [elenco, setElenco] = useState<Conversazione[]>([]);
  const [attuale, setAttuale] = useState<string | null>(null);
  const [messaggi, setMessaggi] = useState<Voce[]>([]);
  const [avvisoFase, setAvvisoFase] = useState('');
  const [attesa, setAttesa] = useState(false);
  const [nota, setNota] = useState('');
  const [allegato, setAllegato] = useState<Allegato | null>(null);
  const { video, testo: bozza, stato: statoBozza, aggiorna, imposta: setBozza, ingresso } = useBozza(allegato);
  const [apre, setApre] = useState(false);
  const [errore, setErrore] = useState('');
  const [pannello, setPannello] = useState<Pannello>(null);
  const [cerca, setCerca] = useState('');
  const [scelta, setScelta] = useState<Conversazione | null>(null);
  const [titolo, setTitolo] = useState('');
  const [certo, setCerto] = useState(false);
  const [lontano, setLontano] = useState(false);
  const [copiato, setCopiato] = useState('');
  const [inLettura, setInLettura] = useState('');
  const [repo, setRepo] = useState<Repo[] | null>(null);
  const [fonte, setFonte] = useState<string | null>(null);
  /** Primo messaggio disegnato. Non avanza da solo: togliere messaggi in alto sposterebbe chi legge. */
  const [dal, setDal] = useState(0);
  const lista = useRef<ComponentRef<typeof ScrollView>>(null), foglio = useRef<ComponentRef<typeof View>>(null), domanda = useRef<ComponentRef<typeof View>>(null);
  /** Dove portare la vista al prossimo cambio: in fondo, o sulla domanda quando arriva la risposta, che si legge dall'inizio. */
  const meta = useRef<{ dove: 'fondo' | 'domanda'; fino: number } | null>(null);
  /** Una chat lunga si disegna a pezzi: per un attimo si resta in fondo, poi comanda chi legge. */
  const porta = (dove: 'fondo' | 'domanda') => { meta.current = { dove, fino: Date.now() + 1_200 }; };
  const vista = useRef({ y: 0, alta: 0, tutto: 0 });
  const misura = () => setLontano(vista.current.tutto - vista.current.y - vista.current.alta > 160);
  const sposta = useRef(() => {});
  sposta.current = () => {
    const m = meta.current;
    if (!m || !messaggi.length) return;
    if (Date.now() > m.fino) { meta.current = null; return; }
    if (m.dove === 'fondo') { lista.current?.scrollToEnd({ animated: attesa }); return; }
    meta.current = null;
    if (foglio.current) domanda.current?.measureLayout(foglio.current, (_, y) => lista.current?.scrollTo({ y: Math.max(0, y - 12), animated: true }), () => {});
  };
  /** Appena chi legge tocca lo schermo la vista è sua: nessuno spostamento automatico in sospeso deve più scattare. */
  const lascia = useCallback(() => { meta.current = null; }, []);
  const TOCCO = { onScrollBeginDrag: lascia, onTouchMove: lascia, onWheel: lascia } as object;
  /** Aggiungere messaggi sopra non deve muovere ciò che si sta leggendo: Safari non lo corregge da solo. */
  const daSopra = useRef<{ y: number; tutto: number } | null>(null);
  const nodo = () => (Platform.OS === 'web' ? (lista.current as unknown as { getScrollableNode(): HTMLElement } | null)?.getScrollableNode() : null);
  const altri = () => { const e = nodo(); meta.current = null; daSopra.current = e ? { y: e.scrollTop, tutto: e.scrollHeight } : { y: vista.current.y, tutto: vista.current.tutto }; setDal((n) => Math.max(0, n - VISIBILI)); };
  // All'apertura il primo disegno può richiedere più della finestra di 1,2 s.
  // Posizioniamo la cronologia già nel primo layout, prima che si possa scorrere.
  const daAprire = useRef<Voce[] | null>(null);
  useLayoutEffect(() => {
    if (daAprire.current !== messaggi) return;
    daAprire.current = null;
    const e = nodo();
    if (e && meta.current?.dove === 'fondo') e.scrollTop = e.scrollHeight;
  }, [messaggi]);

  // Sul web le risposte hanno altezza reale anche fuori schermo. Il contenimento
  // CSS isola la cronologia senza rimisurare tutte le righe a ogni aggiunta.
  // Sul web si corregge prima che lo schermo si ridisegni, così non si vede nemmeno un lampo.
  useLayoutEffect(() => { const e = nodo(), sopra = daSopra.current; if (e && sopra) { daSopra.current = null; e.scrollTop = sopra.y + e.scrollHeight - sopra.tutto; } }, [dal]);
  const aperta = useRef<string | null>(null);
  /** Cambia quando si passa a un'altra chat: ciò che era in corso non deve più toccare lo schermo. */
  const [chi] = useState(identita);
  const turno = useRef(0);
  const interruttore = useRef<AbortController | null>(null);
  const dettatura = useDettatura(preferenze.memoria);
  const { annulla } = dettatura;
  const [sfondo, continua] = useState(false);
  const avvioVoce = useRef(0);

  // [Codex] Il riconoscimento è locale. La richiesta parte solo con «Leggi video».
  const richiestaVideo = useRef<AbortController | null>(null);
  const [leggeVideo, setLeggeVideo] = useState(false);
  const [soloTesto, setSoloTesto] = useState('');
  const webVideo = account?.permessi.includes('web') === true;
  const fermaVideo = useCallback(() => {
    richiestaVideo.current?.abort();
    richiestaVideo.current = null;
    setLeggeVideo(false);
  }, []);
  useFocusEffect(useCallback(() => () => fermaVideo(), [fermaVideo]));
  useLayoutEffect(() => {
    if (!webVideo || allegato || fonte || attesa || apre || pannello) fermaVideo();
  }, [webVideo, allegato, fonte, attesa, apre, pannello, fermaVideo]);
  const propostaVideo = Platform.OS === 'web' && !allegato && !fonte && !apre && !attesa &&
    video && video !== soloTesto ? linkVideo(bozza.current) : null;
  const preparaVideo = async () => {
    const testo = bozza.current, link = linkVideo(testo), mio = turno.current;
    if (!link || propostaVideo?.url !== link.url || !webVideo || chi.signal.aborted || richiestaVideo.current) return;
    const c = new AbortController();
    richiestaVideo.current = c;
    setLeggeVideo(true); setErrore('');
    const scadenza = setTimeout(() => c.abort(), 95000);
    try {
      const scheda = await leggiVideo(link.url, c.signal);
      if (c.signal.aborted || chi.signal.aborted || mio !== turno.current || bozza.current !== testo || richiestaVideo.current !== c) return;
      const domanda = domandaVideo(testo, link.originale);
      setAllegato({ tipo: 'lettura', id: crypto.randomUUID().replace(/-/g, ''), nome: link.sito + '.vtt', scheda });
      setBozza(domanda);
    } catch (e) {
      if (richiestaVideo.current === c && !chi.signal.aborted && mio === turno.current)
        setErrore(e instanceof ErrorVideo ? e.message : 'Non riesco a leggere il video. Avvia il ponte Studia video su questo computer o allega un file SRT o VTT.');
    } finally {
      clearTimeout(scadenza);
      if (richiestaVideo.current === c) fermaVideo();
    }
  };
  const caricaElenco = useCallback(async () => {
    setElenco(await elencaConversazioni());
  }, []);
  useLayoutEffect(() => {
    const ferma = () => { richiestaVideo.current?.abort(); turno.current++; interruttore.current?.abort(); zitto(); };
    chi.signal.addEventListener('abort', ferma);
    return () => { chi.signal.removeEventListener('abort', ferma); ferma(); };
  }, [chi]);
  // In disparte: ciò che è cambiato nelle altre app è già qui alla prima domanda.
  useEffect(() => { aggiornaAbilita(); }, []);
  const conGithub = Boolean(account?.github);
  useEffect(() => { if (conGithub) repoDisponibili().catch(() => {}); }, [conGithub]);
  // Al ritorno dalla voce l'elenco comprende la conversazione appena fatta.
  useFocusEffect(useCallback(() => { caricaElenco().catch(() => {}); return () => { avvioVoce.current++; continua(false); zitto(); annulla(); }; }, [caricaElenco, annulla]));

  const apriGithub = () => { setErrore(''); setPannello('github'); repoDisponibili().then(setRepo).catch((e) => { setPannello(null); setErrore(e instanceof Error ? e.message : 'GitHub non risponde. Riprova.'); }); };

  const nuova = () => {
    fermaVideo(); setSoloTesto('');
    interruttore.current?.abort(); interruttore.current = null; aperta.current = null; turno.current++; avvioVoce.current++; continua(false); zitto(); annulla();
    setAttesa(false);
    setAttuale(null); setMessaggi([]); setDal(0); daSopra.current = null; setFonte(null); setAllegato(null); setErrore(''); setPannello(null);
  };
  const apri = async (id: string) => {
    nuova(); setAttuale(id);
    aperta.current = id;
    try {
      const letti = await leggiMessaggi(id);
      if (aperta.current === id) {
        const righe = letti.map(voce);
        daAprire.current = righe;
        porta('fondo');
        setDal(Math.max(0, righe.length - VISIBILI));
        setMessaggi(righe);
      }
    } catch { setErrore('Non riesco ad aprire questa chat. Riprova.'); }
  };
  const gestisci = (c: Conversazione) => { setScelta(c); setCerto(false); setTitolo(c.titolo); setPannello('conversazione'); };
  const rinomina = async () => {
    const nuovo = titolo.trim().slice(0, 120);
    if (!scelta || !nuovo) return;
    setPannello(null);
    try {
      await rinominaConversazione(scelta.id, nuovo);
      setElenco((e) => e.map((c) => (c.id === scelta.id ? { ...c, titolo: nuovo } : c)));
    } catch { setErrore('Nome non salvato. Riprova.'); }
  };
  const elimina = async (id: string) => {
    setPannello(null);
    try { await eliminaConversazione(id); } catch { setErrore('Chat non eliminata. Riprova.'); return; }
    setElenco((e) => e.filter((c) => c.id !== id));
    if (id === attuale) nuova();
  };

  /** Chiede la risposta per la cronologia data; l'ultima voce è sempre dell'utente. */
  const genera = async (cronologia: Voce[], conversazione: string | null, modello = preferenze.modello, sostituisce?: Voce) => {
    const c = new AbortController();
    interruttore.current = c;
    setAvvisoFase(''); setAttesa(true); setErrore('');
    try {
      // Con un file allegato non si legge GitHub: sono due lavori diversi e la scheda occupa lo stesso spazio.
      const base = baseDi(cronologia, cronologia.length - 1);
      const letto = account?.github && !base ? await consultaGithub(cronologia, fonte, c.signal) : null;
      const domanda = leggiAllegato(cronologia.at(-1)?.testo ?? '').testo, sulla = domandeSullaFoto(cronologia.filter((m) => m.ruolo === 'user').map((m) => m.testo));
      // Vale anche quando si rifà una risposta: una richiesta di modello 3D non porta mai la foto alle AI della chat.
      if (base && comandoScultura(domanda, base.allegato)) throw new Error('La foto va solo al motore 3D: usa il riquadro qui sopra.');
      const guarda = sulla ? permesse.current.get(sulla.foto.id) : undefined;
      const immagine = base?.allegato.tipo === 'immagine' && sulla && destinoFoto(sulla.domande, coperte(guarda), Boolean(account?.permessi.includes('foto'))) === 'libera' ? ((await perAI(base.allegato.id).catch(() => null)) ?? undefined) : undefined;
      if (c.signal.aborted) throw new Error('interrotta');
      if (letto && letto.repo !== fonte) setFonte(letto.repo);
      const r = await chiedi(cronologia, {
        avanza: fase => { if (!c.signal.aborted && interruttore.current === c) setAvvisoFase(FASI[fase]); },
        fonti: letto?.lettura.fonti, immagine, guarda, memoria: preferenze.memoria, rifai: Boolean(sostituisce), precedente: sostituisce?.modello ?? undefined,
        signal: c.signal,
        modello: modello === 'auto' ? undefined : modello,
      });
      const risposta = voce({ ruolo: 'assistant', testo: r.testo, prova: r.prova, modello: etichetta(r, letto?.repo), repo: letto && letto.repo !== TUTTI ? letto.repo : undefined, letta: letto?.lettura.id, ricordi: r.ricordi, fresca: true });
      if (c.signal.aborted) throw new Error('interrotta');
      porta('domanda');
      setMessaggi([...cronologia, risposta]);
      if (conversazione) {
        try {
          const id = await salvaMessaggio(conversazione, risposta);
          setMessaggi((m) => m.map((x) => (x.chiave === risposta.chiave ? { ...x, id } : x)));
          if (!chi.signal.aborted && sostituisce?.id) await eliminaMessaggio(sostituisce.id);
        } catch { if (!c.signal.aborted) setErrore('Risposta ricevuta ma non salvata nella cronologia.'); }
      }
    } catch (e) {
      // La risposta di prima resta al suo posto se quella nuova non arriva.
      if (sostituisce && interruttore.current === c) setMessaggi([...cronologia, sostituisce]);
      if (!c.signal.aborted) setErrore(e instanceof Error ? e.message : 'Qualcosa non ha funzionato. Riprova.');
    } finally {
      if (interruttore.current === c) { interruttore.current = null; setAttesa(false); }
    }
  };

  /** Un ordine esplicito lo esegue la struttura, senza chiamare nessuna AI: funziona anche quando sono tutte esaurite. */
  const ricorda = async (r: { tipo: 'regola' | 'fatto'; testo: string }, cronologia: Voce[], conversazione: string | null) => {
    const mio = turno.current;
    try {
      const nuovo = await aggiungiRicordi(r.tipo, r.testo);
      const esito = voce({ ruolo: 'assistant', testo: nuovo ? `Me lo ricordo, con qualunque AI:\n\n**${r.testo}**\n\nPuoi cambiarlo o cancellarlo in Memoria.` : 'Questo lo ricordavo già.', modello: SEGNO_MEMORIA });
      if (mio === turno.current) { porta('fondo'); setMessaggi([...cronologia, esito]); }
      if (conversazione && !chi.signal.aborted) await salvaMessaggio(conversazione, esito).catch(() => {});
    } catch (e) { if (mio === turno.current) setErrore(e instanceof Error ? e.message : 'Ricordo non salvato. Riprova.'); }
    if (mio === turno.current) setAttesa(false);
  };

  /** L'utente ha visto e approvato la modifica: si apre la pull request e lo si annota nella chat. */
  const approva = async (repoScelto: string, titoloPr: string, modifiche: Modifica[], v: Voce) => {
    // L'approvazione è il messaggio salvato: è lo stesso qui, in un'altra scheda e riaprendo la chat. Senza, una risposta persa potrebbe aprirne due.
    if (!v.id) throw new Error('Questa proposta non è ancora salvata nella cronologia. Riprova fra un attimo; se non cambia, rifai la domanda.');
    const mio = turno.current, conversazione = attuale;
    const pr = await inviaModifica(repoScelto, titoloPr, modifiche, v.id, v.letta);
    const esito = voce({ ruolo: 'assistant', testo: `Ho aperto la [pull request #${pr.numero}](${pr.url}) su ${nomeRepo(repoScelto)}. Il ramo principale non è cambiato: controllala e uniscila tu.`, modello: `${SEGNO_GITHUB}${nomeRepo(repoScelto)}`.slice(0, 80) });
    if (mio === turno.current) { porta('fondo'); setMessaggi((m) => [...m, esito]); }
    if (conversazione && !chi.signal.aborted) await salvaMessaggio(conversazione, esito).catch(() => {});
  };

  /** Un oggetto 3D intero dalla foto: la struttura prepara il riquadro, la foto parte solo con il tasto. */
  const modella = async (testo: string, cronologia: Voce[], conversazione: string | null) => {
    const esito = voce({ ruolo: 'assistant', testo, modello: 'Gian AI' });
    porta('domanda'); setMessaggi([...cronologia, esito]); setAttesa(false);
    if (conversazione && !chi.signal.aborted) await salvaMessaggio(conversazione, esito).catch(() => {});
  };

  /** Creare una repo o pubblicare un sito: la struttura mostra cosa farà e aspetta il tasto. */
  const prepara = async (lavoro: Lavoro, cronologia: Voce[], conversazione: string | null) => {
    const esito = voce({ ruolo: 'assistant', testo: lavoro.tipo === 'crea' ? 'Controlla il nome e scegli chi può vederla.' : 'Controlla e approva: poi il sito va online.', modello: `${SEGNO_GITHUB}${lavoro.nome}`.slice(0, 80), lavoro });
    porta('fondo'); setMessaggi([...cronologia, esito]); setAttesa(false);
    if (conversazione && !chi.signal.aborted) await salvaMessaggio(conversazione, esito).catch(() => {});
  };
  const esegui = async (lavoro: Lavoro, privata: boolean) => {
    const mio = turno.current, conversazione = attuale;
    const scrivi = async (testo: string) => {
      const esito = voce({ ruolo: 'assistant', testo, modello: `${SEGNO_GITHUB}${lavoro.nome}`.slice(0, 80) });
      if (mio === turno.current) { porta('fondo'); setMessaggi((m) => [...m, esito]); }
      if (conversazione && !chi.signal.aborted) await salvaMessaggio(conversazione, esito).catch(() => {});
    };
    if (lavoro.tipo === 'crea') {
      const r = await creaRepo(lavoro.nome, privata);
      if (mio === turno.current) setFonte(r.nome);
      await scrivi(`Ho creato la repo [${nomeRepo(r.nome)}](${r.url}), ${privata ? 'privata' : 'pubblica'}. È già collegata a questa chat: dimmi cosa metterci, per esempio «crea index.html con…». Ogni modifica passa dalla tua approvazione.`);
      return;
    }
    const mia = (await repoDisponibili()).find((r) => nomeRepo(r.nome).toLowerCase() === lavoro.nome);
    if (!mia) throw new Error('Non trovo questa repo fra quelle collegate a Gian AI.');
    if (chi.signal.aborted) return;
    const { segno, sito } = await pubblicaRepo(mia.nome);
    let ultimo: { fase: string; url?: string } = { fase: 'attesa' };
    for (let i = 0; i < 90 && ultimo.fase === 'attesa' && mio === turno.current; i++) {
      await new Promise((r) => setTimeout(r, i ? 7_000 : 1_500));
      if (chi.signal.aborted) return;
      ultimo = await statoPubblicazione(segno).catch(() => ultimo);
    }
    const dettagli = ultimo.url ? ` [Dettagli](${ultimo.url})` : '';
    await scrivi(ultimo.fase === 'fatta' ? `Pubblicato: [${sito.slice(8)}](${sito})` : ultimo.fase === 'fallita' ? `La pubblicazione non è riuscita: il sito di prima, se c’era, è rimasto com’era.${dettagli}` : `La pubblicazione è ancora in corso. Se riesce, il sito sarà su [${sito.slice(8)}](${sito}).${dettagli}`);
  };

  /** Rifà l'ultima risposta, anche con un'altra AI. */
  const rifai = (modello: string, daTasto = false) => {
    const ultima = messaggi.at(-1);
    setPannello(null);
    if ((attesa && !daTasto) || ultima?.ruolo !== 'assistant') return;
    zitto();
    const prima = messaggi.slice(0, -1);
    setMessaggi(prima);
    genera(prima, attuale, modello, ultima);
  };
  const copia = async (m: Voce) => {
    if (!(await Clipboard.setStringAsync(m.testo).catch(() => false))) { setErrore('Copia non riuscita.'); return; }
    setCopiato(m.chiave);
    setTimeout(() => setCopiato((c) => (c === m.chiave ? '' : c)), 1_600);
  };
  const ascolta = async (m: Voce) => {
    if (inLettura === m.chiave) { zitto(); setInLettura(''); return; }
    setInLettura(m.chiave);
    try { sblocca(); await parla(daLeggere(m.testo), Boolean(account?.vocePersonale && preferenze.vocePersonale)); }
    catch { setErrore('La voce non è disponibile su questo dispositivo.'); }
    setInLettura((c) => (c === m.chiave ? '' : c));
  };

  /** Foto che l'utente ha detto con il tasto di far leggere a un'AI. Solo finché l'app è aperta: riaprendo si chiede di nuovo. */
  const permesse = useRef(new Map<string, string>());
  const mostraFoto = async () => {
    const prima = messaggi.slice(0, -1), sulla = domandeSullaFoto(prima.filter((m) => m.ruolo === 'user').map((m) => m.testo)), mio = turno.current;
    if (!sulla || attesa) return;
    setErrore(''); setAttesa(true);
    try {
      const foto = await perAI(sulla.foto.id); if (!foto) throw new Error('Questa foto non è più su questo dispositivo.');
      const impronta = await improntaFoto(foto);
      if (chi.signal.aborted) return;
      const { permesso } = await chiedi(prima, { permetti: impronta, memoria: preferenze.memoria });
      if (chi.signal.aborted || mio !== turno.current) return;
      if (!permesso) throw new Error('La foto resta qui. Se vuoi farla leggere, allegala di nuovo.');
      permesse.current.set(sulla.foto.id, permesso);
    } catch (e) { if (mio === turno.current) { setErrore(e instanceof Error ? e.message : 'Riprova.'); setAttesa(false); } return; }
    rifai(preferenze.modello, true);
  };
  /** Il sì ai dati riservati si dà una volta sola, poi si risponde alla domanda rimasta in sospeso. */
  const consenti = async (cosa: Permesso[]) => {
    const mio = turno.current; if (attesa) return;
    setErrore(''); setAttesa(true);
    try { await permetti(cosa); } catch (e) { if (mio === turno.current) { setErrore(e instanceof Error ? e.message : 'Scelta non salvata. Riprova.'); setAttesa(false); } return; }
    if (mio === turno.current) rifai(preferenze.modello, true);
  };
  const inviando = useRef(false);
  const invia = async (contenuto = bozza.current) => {
    const testo = contenuto.trim() || (allegato ? (allegato.tipo === 'pagina' ? 'Guarda questa pagina e dimmi cosa contiene.' : 'Guarda questo file e dimmi cosa contiene.') : '');
    // `attesa` cambia solo al disegno successivo: due tocchi veloci manderebbero la domanda due volte.
    if (!testo || attesa || apre || inviando.current || richiestaVideo.current || (propostaVideo && contenuto === bozza.current)) return;
    // Dettando si può superare il limite: il testo resta nella casella, con l'avviso.
    if (conAllegato(testo, allegato).length > TESTO_MAX) { setBozza(testo); return; }
    setNota('');
    inviando.current = true; setTimeout(() => { inviando.current = false; }, 400);
    const intero = conAllegato(testo, allegato), cronologia = [...messaggi, voce({ ruolo: 'user', testo: intero })];
    setSoloTesto(''); setBozza(''); setAllegato(null); porta('fondo'); setMessaggi(cronologia); setErrore(''); setAttesa(true);
    let id = attuale;
    const mio = turno.current;
    try {
      id = await preparaConversazione(id, testo);
      if (chi.signal.aborted) return;
      if (mio === turno.current) setAttuale(id);
      await salvaMessaggio(id, { ruolo: 'user', testo: intero });
      caricaElenco().catch(() => {});
    } catch { /* senza cronologia la chat funziona comunque */ }
    if (chi.signal.aborted || mio !== turno.current) return;
    const ordine = allegato ? null : comandoRicorda(testo);
    const lavoro = !allegato && account?.github ? comandoCantiere(testo) : null;
    // Se non si sa ancora se il motore c'è, si chiede: intanto la foto non va a nessuna AI al posto suo.
    const pronto = comandoScultura(testo, baseDi(cronologia, cronologia.length - 1)?.allegato ?? null), conto = pronto && !account ? await leggiAccount().catch(() => null) : account;
    if (chi.signal.aborted || mio !== turno.current) return;
    if (pronto && !conto?.scultura) { await modella(conto ? SCULTURA_SPENTA : SCULTURA_IGNOTA, cronologia, id); return; }
    const scultura = pronto;
    if (ordine) await ricorda(ordine, cronologia, id); else if (scultura) await modella(scultura, cronologia, id); else if (lavoro) await prepara(lavoro, cronologia, id); else await genera(cronologia, id);
  };

  const scegli = async () => {
    fermaVideo();
    setErrore(''); const mio = turno.current;
    try { const f = await scegliFile(); if (!f || chi.signal.aborted) return; setApre(true); const a = await allega(f); if (mio === turno.current) setAllegato(a); }
    catch (e) { if (mio === turno.current) setErrore(e instanceof Error && e.message ? e.message : 'Il file non si apre.'); }
    setApre(false);
  };

  /** Una pagina copiata con il segnalibro diventa un allegato appena la si incolla. */
  const scrivi = (t: string) => {
    if (richiestaVideo.current) fermaVideo();
    if (soloTesto && linkVideo(t)?.url !== soloTesto) setSoloTesto('');
    const p = t.includes('<<<FINE ALLEGATO') ? estraiPagina(t) : null; if (p) { setAllegato(p.allegato); setBozza(p.resto); } else aggiorna(t); };

  // Dopo la trascrizione servono i valori di quel momento, non quelli di quando è partita la registrazione.
  const adesso = useRef({ invia });
  adesso.current = { invia };
  /** Senza il permesso il microfono non si accende nemmeno. */
  const [chiedeVoce, setChiedeVoce] = useState(false);
  const consentiVoce = async () => {
    setErrore('');
    try { await permetti(['voce']); } catch { setErrore('Scelta non salvata. Riprova.'); return; }
    setChiedeVoce(false);
    if (dettatura.sospesa) usaDettato(dettatura.riprova(), false); else setNota('Va bene. Tocca il microfono e parla.');
  };
  /** Account non ancora arrivato = nessun permesso: prima si legge, poi semmai si accende il microfono. */
  const puoContinuare = Platform.OS !== 'web' && process.env.EXPO_PUBLIC_DETTATURA_SFONDO === 'accesa';
  const avviaDettatura = async () => { const richiesta = ++avvioVoce.current, mio = turno.current, conto = account ?? await leggiAccount().catch(() => null); if (richiesta !== avvioVoce.current || mio !== turno.current) return; if (!conto?.permessi.includes('voce')) { setChiedeVoce(true); return; } setErrore(''); setNota(''); dettatura.inizia(() => chiudi.current(false), puoContinuare && sfondo).catch((e) => setErrore(e instanceof Error ? e.message : 'Il microfono non è disponibile.')); };
  const usaDettato = async (lavoro: Promise<string | null>, spedisci: boolean) => {
    setErrore('');
    try {
      const detto = await lavoro;
      if (!detto) return;
      const tutto = [bozza.current.trim(), detto].filter(Boolean).join(' ');
      if (spedisci) adesso.current.invia(tutto); else setBozza(tutto);
    } catch (e) { if (e instanceof ErroreRete && e.codice === 'consenso_voce') { setChiedeVoce(true); return; } setErrore(e instanceof Error ? e.message : 'Trascrizione non riuscita. Riprova.'); }
  };
  /** Il microfono lascia il testo nella casella; la freccia lo invia subito. */
  const chiudiDettatura = (spedisci: boolean) => usaDettato(dettatura.ferma(), spedisci);
  const chiudi = useRef(chiudiDettatura);
  chiudi.current = chiudiDettatura;
  useEffect(() => {
    if (dettatura.fase === 'spenta') continua(false);
    if (dettatura.fase !== 'ascolto') return;
    const t = setTimeout(() => { chiudi.current(false).then(() => setNota('Registrazione di 10 minuti: è il massimo per volta. Tocca di nuovo il microfono per continuare, il testo si aggiunge.')); }, DETTATURA_MS);
    return () => clearTimeout(t);
  }, [dettatura.fase]);
  const ascoltando = dettatura.fase === 'ascolto', occupata = dettatura.fase === 'avvio' || dettatura.fase === 'trascrive';
  const troppo = typeof statoBozza === 'number';
  const inviabile = !leggeVideo && !propostaVideo && !occupata && !apre && !troppo && (ascoltando || statoBozza === 'pronta' || Boolean(allegato));

  /** Il file su cui lavora ogni risposta. Si ricalcola solo quando cambia la chat. */
  const basi = useMemo(() => (messaggi.some((m) => m.ruolo === 'user' && m.testo.includes('<<<ALLEGATO')) ? messaggi.map((_, i) => baseDi(messaggi, i)) : []), [messaggi]);
  const ultimaMia = messaggi.findLastIndex((m) => m.ruolo === 'user');
  // Le azioni restano le stesse a ogni disegno: così scrivere nella casella non ridisegna le risposte già lette.
  const ora = useRef({} as Azioni);
  ora.current = {
    approva, esegui, invia, copia, ascolta, rifai: () => setPannello('rifai'), mostraFoto, consenti,
    tolto: (chiave, r) => setMessaggi((m) => m.map((x) => (x.chiave === chiave ? { ...x, ricordi: x.ricordi?.filter((y) => y !== r) } : x))),
  };
  const fare = useMemo<Azioni>(() => ({
    approva: (...a) => ora.current.approva(...a), esegui: (...a) => ora.current.esegui(...a), invia: (t) => ora.current.invia(t), copia: (v) => ora.current.copia(v),
    ascolta: (v) => ora.current.ascolta(v), rifai: () => ora.current.rifai(), mostraFoto: () => ora.current.mostraFoto(), consenti: (c) => ora.current.consenti(c), tolto: (...a) => ora.current.tolto(...a),
  }), []);

  // Digitazione, misuratore del microfono e tasto di scorrimento non cambiano la storia.
  const righeChat = useMemo(() => messaggi.slice(dal).map((m, k) => {
    const index = dal + k;
    return m.ruolo === 'user'
      ? <View key={m.chiave} ref={index === ultimaMia ? domanda : undefined} collapsable={false}><Mio voce={m} /></View>
      : <Risposta key={m.chiave} voce={m} attiva={index === messaggi.length - 1 && !attesa} copiata={copiato === m.chiave} letta={inLettura === m.chiave} base={basi[index]} chiesta={chiestaPer(messaggi, index)} fare={fare} />;
  }), [messaggi, dal, ultimaMia, attesa, copiato, inLettura, basi, fare]);

  const trovate = cerca.trim() ? elenco.filter((c) => c.titolo.toLocaleLowerCase('it').includes(cerca.trim().toLocaleLowerCase('it'))) : elenco;
  const cronologia = (
    <View style={s.cronologia}>
      <View style={s.rigaTitolo}>
        <Testo tipo="titolo" style={{ fontSize: 22 }}>Gian AI</Testo>
        {!larga && <Tasto nome="chiudi" etichetta="Chiudi cronologia" onPress={() => setPannello(null)} />}
      </View>
      <Pressable role="button" onPress={nuova} style={s.voceMenu}><Icona nome="nuova" colore={colori.fucsia} /><Testo tipo="medio">Nuova chat</Testo></Pressable>
      <Pressable role="button" disabled={attesa || apre || Boolean(allegato)} onPress={() => setPannello('progetti')} style={s.voceMenu}>
        <Icona nome="allega" colore={colori.azzurro} /><Testo tipo="medio">Progetti</Testo>
      </Pressable>
      {elenco.length > 5 || cerca ? (
        <View style={s.cerca}>
          <Icona nome="cerca" misura={18} colore={colori.tenue} />
          <TextInput {...INTERNO} aria-label="Cerca nelle chat" value={cerca} onChangeText={setCerca} placeholder="Cerca" placeholderTextColor={colori.tenue} selectionColor={colori.fucsia} style={s.ingressoCerca} />
          {cerca ? <Tasto nome="chiudi" etichetta="Cancella ricerca" misura={16} colore={colori.tenue} onPress={() => setCerca('')} /> : null}
        </View>
      ) : null}
      <FlatList data={perPeriodo(trovate)} initialNumToRender={40} keyExtractor={(c) => (typeof c === 'string' ? c : c.id)} style={{ flex: 1 }}
        ListEmptyComponent={<Testo tipo="nota" style={{ paddingVertical: 12 }}>{cerca ? 'Nessuna chat con questo nome.' : 'Le tue chat compariranno qui.'}</Testo>}
        renderItem={({ item }) => typeof item === 'string' ? <Testo tipo="nota" role="heading" style={s.periodo}>{item}</Testo> : (
          <View style={[s.riga, item.id === attuale && { backgroundColor: colori.bordo }]}>
            <Pressable role="button" onPress={() => apri(item.id)} style={{ flex: 1, paddingVertical: 11 }}><Testo numberOfLines={1}>{item.titolo}</Testo></Pressable>
            <Tasto nome="altro" etichetta={`Gestisci ${item.titolo}`} colore={colori.tenue} misura={22} onPress={() => gestisci(item)} />
          </View>
        )} />
      <Pressable role="button" onPress={() => { setPannello(null); router.push('/memoria'); }} style={s.voceMenu}><Icona nome="memoria" /><Testo tipo="medio">Memoria</Testo></Pressable>
      <Pressable role="button" onPress={() => { setPannello(null); router.push('/impostazioni'); }} style={s.voceMenu}><Icona nome="impostazioni" /><Testo tipo="medio">Impostazioni</Testo></Pressable>
    </View>
  );

  const scelte = [{ id: 'auto', etichetta: 'Automatico', nota: 'La più adatta alla domanda' },
    ...(account?.modelli ?? []).map((m) => ({ id: m.id, etichetta: m.etichetta, nota: [m.fornitore, m.attitudini.map((a) => ATTITUDINI[a] ?? a).join(', ') || 'uso generale'].join(' · ') }))];
  const scelto = scelte.find((m) => m.id === preferenze.modello) ?? scelte[0];

  return (
    <SafeAreaView style={{ flex: 1, flexDirection: 'row', backgroundColor: colori.nero }}>
      {larga && <View style={{ width: 288, borderRightWidth: 1, borderColor: colori.bordo }}>{cronologia}</View>}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.testata}>
          {larga ? <View style={{ width: 44 }} /> : <Tasto nome="menu" etichetta="Apri cronologia" onPress={() => setPannello('cronologia')} />}
          <Pressable role="button" aria-label={`Modello: ${scelto.etichetta}. Cambia`} onPress={() => setPannello('modelli')} style={s.sceltaModello}>
            <Testo tipo="medio">{scelto.id === 'auto' ? 'Gian AI' : scelto.etichetta}</Testo><Icona nome="giu" misura={18} colore={colori.tenue} />
          </Pressable>
          <Tasto nome="nuova" etichetta="Nuova chat" onPress={nuova} />
        </View>

        <View style={{ flex: 1 }}>
        {/* Niente elenco virtuale: smontava e rimisurava le risposte lunghe durante lo scorrimento, e su iPhone il testo saltava. */}
        <ScrollView ref={lista} style={[{ flex: 1 }, Platform.OS === 'web' && ({ contain: 'strict' } as object)]} keyboardShouldPersistTaps="handled" {...TOCCO}
          contentContainerStyle={[s.colonna, { flexGrow: 1, paddingVertical: 20 }, !messaggi.length && { justifyContent: 'center' }]}
          onLayout={(e) => { vista.current.alta = e.nativeEvent.layout.height; misura(); }}
          onScroll={({ nativeEvent: n }) => { vista.current = { y: n.contentOffset.y, alta: n.layoutMeasurement.height, tutto: n.contentSize.height }; misura(); }}
          scrollEventThrottle={100}
          onContentSizeChange={(_, tutto) => {
            const sopra = daSopra.current; daSopra.current = null;
            if (sopra) lista.current?.scrollTo({ y: sopra.y + tutto - sopra.tutto, animated: false });
            vista.current.tutto = tutto; misura();
            if (meta.current) setTimeout(() => sposta.current(), 40);
          }}>
          <View ref={foglio} collapsable={false} style={{ gap: 26 }}>
          {!messaggi.length && !attuale ? (
            <View style={{ alignItems: 'center' }}><Pressable role="button" aria-label="Conversazione a voce" onPress={() => router.push('/voce')} style={({ pressed }) => [{ borderRadius: 999 }, pressed && { opacity: 0.7 }]}><Sfera dimensione={220} /></Pressable></View>
          ) : null}
          {dal > 0 && messaggi.length ? <Bottone testo="Mostra i messaggi precedenti" variante="testo" onPress={altri} /> : null}
          {righeChat}
            <View style={{ gap: 12 }}>
              {attesa && <View role="status" aria-label="Gian AI sta rispondendo"><Sfera dimensione={44} fase="pensa" />{avvisoFase ? <Testo tipo="nota">{avvisoFase}</Testo> : null}</View>}
              {errore ? <><Avviso>{errore}</Avviso>{!attesa && messaggi.at(-1)?.ruolo === 'user' && (
                <View style={{ alignSelf: 'flex-start' }}><Bottone testo="Riprova" variante="linea" onPress={() => { const o = comandoRicorda(leggiAllegato(messaggi.at(-1)!.testo).testo); if (o) { setAttesa(true); setErrore(''); ricorda(o, messaggi, attuale); } else genera(messaggi, attuale); }} /></View>)}</> : null}
              {!attesa && !errore && messaggi.length ? <Testo tipo="nota" style={{ fontSize: 12 }}>Gian AI può sbagliare: verifica le informazioni importanti.</Testo> : null}
            </View>
          </View>
        </ScrollView>
          {lontano && messaggi.length ? <Pressable role="button" aria-label="Vai in fondo" onPress={() => lista.current?.scrollToEnd({ animated: true })} style={s.fondo}><Icona nome="fondo" misura={20} /></Pressable> : null}
        </View>

        <View style={[s.colonna, { paddingBottom: 12, paddingTop: 6 }]}>
          {fonte ? (
            <View style={s.fonte}>
              <Pressable role="button" aria-label={`GitHub: ${nomeRepo(fonte)}. Cambia`} onPress={apriGithub} style={s.pastiglia}>
                <Icona nome="codice" misura={16} colore={colori.azzurro} />
                <Testo tipo="nota" numberOfLines={1} style={{ flexShrink: 1, color: colori.azzurro }}>{nomeRepo(fonte)}</Testo>
              </Pressable>
              <Tasto nome="chiudi" etichetta="Scollega GitHub da questa chat" misura={16} colore={colori.tenue} onPress={() => setFonte(null)} />
            </View>
          ) : null}
          {chiedeVoce ? (
            <View style={{ gap: 10, paddingBottom: 12 }}>
              <Testo>{VOCE_DA_CHIEDERE}</Testo>
              <View style={{ flexDirection: 'row', gap: 10 }}><Bottone testo="Va bene, trascrivi" variante="linea" onPress={consentiVoce} /><Bottone testo="No" variante="testo" onPress={() => { setChiedeVoce(false); annulla(); }} /></View>
            </View>
          ) : null}
          {!chiedeVoce && dettatura.sospesa && dettatura.fase === 'spenta' ? (
            <View style={s.fonte}>
              <Testo tipo="nota" style={{ flex: 1 }}>Registrazione salvata</Testo>
              <Bottone testo="Riprova" etichetta="Riprova a trascrivere" variante="testo" onPress={() => usaDettato(dettatura.riprova(), false)} />
              <Tasto nome="chiudi" etichetta="Scarta la registrazione" misura={16} colore={colori.tenue} onPress={() => { annulla(); setErrore(''); }} />
            </View>
          ) : null}
          {propostaVideo && !ascoltando && !occupata ? (
            <View style={{ gap: 5, paddingBottom: 6 }}>
              <Testo tipo="nota" role="status">{leggeVideo ? 'Cerco i sottotitoli…' : webVideo
                ? 'Il ponte Studia video su questo computer contatta ' + propostaVideo.sito + ' solo per il video. Controlla il testo prima di inviarlo.'
                : 'Per leggere i sottotitoli abilita la ricerca web in Impostazioni oppure allega un file SRT o VTT.'}</Testo>
              {!leggeVideo && <Testo tipo="nota">Con “Solo testo”, quando premi Invia condividi il link originale con tutti i suoi parametri.</Testo>}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {leggeVideo ? <Bottone testo="Annulla lettura" variante="linea" onPress={fermaVideo} /> : <>
                  {webVideo ? <Bottone testo="Leggi video" etichetta="Leggi video" onPress={preparaVideo} /> : null}
                  <Bottone testo="Solo testo" variante="linea" onPress={() => { setSoloTesto(video); setErrore(''); }} />
                </>}
              </View>
            </View>
          ) : null}
          {allegato || apre ? (
            <View style={s.fonte}>
              <View style={s.pastiglia}><Icona nome="allega" misura={16} colore={colori.azzurro} /><Testo role={apre ? 'status' : undefined} tipo="nota" numberOfLines={1} style={{ flexShrink: 1, color: colori.azzurro }}>{allegato?.nome ?? 'Apro il file…'}</Testo></View>
              {allegato ? <Tasto nome="chiudi" etichetta="Togli il file" misura={16} colore={colori.tenue} onPress={() => setAllegato(null)} /> : null}
            </View>
          ) : null}
          {allegato?.tipo === 'lettura' ? <View style={{ maxHeight: 160, gap: 5 }}>
            <Testo tipo="nota">Controlla la copia da inviare alle AI e salvare nella chat. I file possono contenere testo invisibile. Le modifiche qui non cambiano la scheda originale.</Testo>
            <TextInput aria-label="Estratto da condividere" multiline maxLength={8000} style={{ color: colori.tenue, height: 74 }} value={allegato.scheda} onChangeText={scheda => setAllegato({ ...allegato, scheda })} />
          </View> : null}
          {puoContinuare && !occupata && !attesa ? (
            ascoltando ? (sfondo ? <Testo tipo="nota">Registrazione anche a schermo bloccato · massimo 10 minuti</Testo> : null) :
            <Pressable role="checkbox" aria-checked={sfondo} onPress={() => { avvioVoce.current++; continua(x => !x); }} style={{ paddingVertical: 10 }}>
              <Testo tipo="nota">{sfondo ? '☑' : '☐'} Continua la prossima dettatura a schermo bloccato (max 10 min)</Testo>
            </Pressable>
          ) : null}
          {troppo ? <Avviso>{`Il testo è troppo lungo: ${statoBozza.toLocaleString('it-IT')} caratteri su ${TESTO_MAX.toLocaleString('it-IT')}. Accorcialo o invialo in due parti.`}</Avviso> : nota ? <Testo role="status" tipo="nota" style={{ paddingHorizontal: 6, paddingBottom: 8 }}>{nota}</Testo> : null}
          <View style={s.composizione}>
            {dettatura.fase === 'trascrive' ? <Tasto nome="chiudi" etichetta="Smetti di aspettare la trascrizione" misura={20} colore={colori.tenue} onPress={dettatura.lascia} /> : ascoltando ? <Tasto nome="chiudi" etichetta="Annulla la registrazione" misura={20} colore={colori.tenue} onPress={annulla} />
              : account?.github && !fonte && !occupata ? <Tasto nome="codice" etichetta="Leggi da GitHub" misura={20} colore={colori.tenue} onPress={apriGithub} /> : allegatiDisponibili && !occupata ? null : <View style={{ width: 14 }} />}
            {allegatiDisponibili && !ascoltando && !occupata ? <Tasto nome="allega" etichetta="Allega un file" misura={20} colore={colori.tenue} onPress={scegli} /> : null}
            {ascoltando ? <Onda livello={dettatura.livello} /> : occupata ? <Testo role="status" style={s.trascrivo}>{dettatura.fase === 'avvio' ? 'Accendo il microfono…' : 'Trascrivo…'}</Testo> : (
              <TextInput {...INTERNO} {...ingresso} aria-label="Messaggio" onChangeText={scrivi} placeholder="Scrivi a Gian AI" placeholderTextColor={colori.tenue} selectionColor={colori.fucsia}
                multiline style={s.ingresso}
                onKeyPress={Platform.OS !== 'web' || !larga ? undefined : (e) => {
                  const n = e.nativeEvent as { key: string; shiftKey?: boolean; isComposing?: boolean };
                  if (n.key === 'Enter' && !n.shiftKey && !n.isComposing) { e.preventDefault(); invia(); }
                }} />
            )}
            {attesa ? <Tasto nome="ferma" etichetta="Interrompi" onPress={() => { interruttore.current?.abort(); }} />
              : <>
                <Pressable role="button" aria-label={ascoltando ? 'Ferma la registrazione' : 'Registra la voce'} disabled={occupata || leggeVideo} onPress={() => (ascoltando ? chiudiDettatura(false) : avviaDettatura())}
                  style={[s.tondo, ascoltando && { backgroundColor: colori.azzurro }, occupata && { opacity: 0.4 }]}><Icona nome={ascoltando ? 'fatto' : 'microfono'} colore={ascoltando ? colori.nero : colori.azzurro} /></Pressable>
                <Pressable role="button" aria-label="Invia" disabled={!inviabile} onPress={() => (ascoltando ? chiudiDettatura(true) : invia())}
                  style={[s.tondo, { backgroundColor: colori.fucsia }, !inviabile && { opacity: 0.35 }]}><Icona nome="invia" colore={colori.nero} /></Pressable>
              </>}
          </View>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={pannello !== null && !(larga && pannello === 'cronologia')} transparent animationType="fade" onRequestClose={() => setPannello(null)}>
        <Pressable aria-label="Chiudi" style={[s.velo, pannello === 'modelli' && { backgroundColor: 'rgba(0,0,0,0.45)' }]} onPress={() => setPannello(null)} />
        {pannello === 'cronologia' ? <SafeAreaView style={s.cassetto}>{cronologia}</SafeAreaView> : pannello === 'conversazione' ? (
          <View style={[s.foglio, { gap: 16 }]}>
            <Campo etichetta="Nome della chat" value={titolo} onChangeText={setTitolo} maxLength={120} onSubmitEditing={rinomina} returnKeyType="done" />
            <Bottone testo="Salva il nome" onPress={rinomina} disabilitato={!titolo.trim()} />
            <Bottone testo={certo ? 'Sì, elimina per sempre' : 'Elimina la chat'} variante="pericolo" onPress={() => { if (!certo) setCerto(true); else if (scelta) elimina(scelta.id); }} />
          </View>
        ) : pannello === 'progetti' ? (
          <View style={s.foglio}><Progetti chiudi={() => setPannello(null)} allega={a => { setAllegato(a); setPannello(null); }} /></View>
        ) : pannello === 'github' ? (
          <View style={s.foglio}>
            <Testo tipo="medio">Quale repo apro?</Testo>
            <Testo tipo="nota" style={{ paddingBottom: 8 }}>Una chat che legge GitHub non va mai a Gemini. Se cerchi sul web parte solo la tua domanda, mai il codice. Ogni modifica passa dalla tua approvazione.</Testo>
            {repo ? <ScrollView style={{ flexGrow: 0 }}>
              {[{ nome: TUTTI, privato: true, descrizione: 'L’elenco. Per leggerne o modificarne una basta nominarla', aggiornato: '' }, ...repo].map((r) => (
                <Pressable key={r.nome} role="radio" aria-label={nomeRepo(r.nome)} aria-checked={r.nome === fonte} onPress={() => { setFonte(r.nome); setPannello(null); }} style={[s.voceMenu, { minHeight: 58 }]}>
                  <View style={[s.pallino, r.nome === fonte && { backgroundColor: colori.fucsia, borderColor: colori.fucsia }]} />
                  <View style={{ flex: 1 }}><Testo>{r.nome === TUTTI ? 'Tutte le repo' : nomeRepo(r.nome)}</Testo><Testo tipo="nota" numberOfLines={1} style={{ fontSize: 13 }}>{r.nome === TUTTI ? r.descrizione : [r.privato ? 'privata' : 'pubblica', r.descrizione].filter(Boolean).join(' · ')}</Testo></View>
                </Pressable>
              ))}
            </ScrollView> : <Sfera dimensione={44} fase="pensa" />}
          </View>
        ) : (
          <View testID="scelta-ai" style={pannello === 'modelli' ? [s.tendina, { top: margini.top + 56, left: larga ? 288 : 0 }] : s.foglio}>
            <Testo tipo="medio" style={{ paddingBottom: 8 }}>{pannello === 'rifai' ? 'Rifai la risposta con' : 'Chi risponde'}</Testo>
            <ScrollView style={{ flexGrow: 0 }}>
              {scelte.map((m) => (
                <Pressable key={m.id} role={pannello === 'rifai' ? 'button' : 'radio'} aria-label={m.etichetta} aria-checked={pannello === 'rifai' ? undefined : m.id === scelto.id}
                  onPress={() => { if (pannello === 'rifai') rifai(m.id); else { imposta({ modello: m.id }); setPannello(null); } }} style={[s.voceMenu, { minHeight: 58 }]}>
                  {pannello === 'rifai' ? null : <View style={[s.pallino, m.id === scelto.id && { backgroundColor: colori.fucsia, borderColor: colori.fucsia }]} />}
                  <View style={{ flex: 1 }}><Testo>{m.etichetta}</Testo><Testo tipo="nota" style={{ fontSize: 13 }}>{m.nota}</Testo></View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
      </Modal>
    </SafeAreaView>
  );
}

type Azioni = {
  approva: (repo: string, titolo: string, m: Modifica[], v: Voce) => Promise<void>; esegui: (l: Lavoro, privata: boolean) => Promise<void>;
  invia: (testo: string) => void; copia: (v: Voce) => void; ascolta: (v: Voce) => void; rifai: () => void; mostraFoto: () => void; consenti: (cosa: Permesso[]) => void; tolto: (chiave: string, r: RicordoProposto) => void;
};
/** L'ultima cosa scritta dall'utente prima di quella risposta. Una stringa: non fa ridisegnare le righe. */
const chiestaPer = (m: Voce[], i: number) => { for (let k = i - 1; k >= 0; k--) if (m[k].ruolo === 'user') return leggiAllegato(m[k].testo).testo; return ''; };
const Mio = memo(function Mio({ voce: v }: { voce: Voce }) {
  const { testo, allegato } = leggiAllegato(v.testo);
  return <View style={[s.mio, allegato && { width: '86%', gap: 8 }]}>{allegato ? <FileAllegato allegato={allegato} /> : null}<Testo selectable style={{ fontSize: 17 }}>{testo}</Testo></View>;
});

const Risposta = memo(function Risposta({ voce: v, attiva, copiata, letta, base = null, chiesta, fare }: { voce: Voce; attiva: boolean; copiata: boolean; letta: boolean; base?: Base | null; chiesta: string; fare: Azioni }) {
  const { p, opere, fonti } = useMemo(() => {
    const [testo, elencoFonti] = v.testo.split(FONTI);
    const letto = leggiOpere(testo);
    return { p: leggiProposta(letto.testo), opere: letto.opere, fonti: [...(elencoFonti ?? '').matchAll(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g)] };
  }, [v.testo]);
  const { repo } = v;
  return (
    <View style={{ gap: 10 }}>
      {p.testo ? <Markdown testo={p.testo} /> : null}
      {opere.map((o, i) => <Opera key={i} opera={o} fresca={Boolean(v.fresca)} onChiedi={attiva ? fare.invia : undefined} chiesta={chiesta} base={base && { ...base, prima: [...base.prima, ...opere.slice(0, i).filter((x) => x.tipo === 'ritocco').map((x) => x.corpo)] }} />)}
      {fonti.length ? (
        <View aria-label="Fonti" style={s.fonti}>
          {fonti.map(([, sito, url]) => <Pressable key={url} role="link" aria-label={sito} onPress={() => { Linking.openURL(url).catch(() => {}); }} style={({ pressed }) => [s.sito, pressed && { opacity: 0.6 }]}><Testo tipo="nota" numberOfLines={1} style={{ color: colori.azzurro }}>{sito}</Testo></Pressable>)}
        </View>
      ) : null}
      {p.modifiche.length ? <Proposta modifiche={p.modifiche} repo={repo && nomeRepo(repo)} onApprova={attiva && repo && !p.incompleta ? (t) => fare.approva(repo, t, p.modifiche, v) : undefined} onControlla={attiva && repo && v.id && !p.incompleta ? () => { preparaModifica(repo, p.modifiche, v.id!, v.letta).catch(() => {}); } : undefined} /> : null}
      {v.lavoro ? <Cantiere lavoro={v.lavoro} onApprova={attiva ? fare.esegui : undefined} /> : null}
      {attiva && v.testo === FOTO_DA_CHIEDERE ? <View style={{ alignSelf: 'flex-start' }}><Bottone testo="Fai leggere la foto a un’AI" variante="linea" onPress={fare.mostraFoto} /></View> : null}
      {attiva && v.testo === CONSENSO_DA_CHIEDERE ? <View style={{ alignSelf: 'flex-start' }}><Bottone testo="Va bene, continua" variante="linea" onPress={() => fare.consenti([...DATI])} /></View> : null}
      {attiva && v.testo === WEB_DA_CHIEDERE ? <View style={{ alignSelf: 'flex-start' }}><Bottone testo="Va bene, cerca" variante="linea" onPress={() => fare.consenti(['web'])} /></View> : null}
      {p.incompleta ? <Avviso>La proposta è arrivata incompleta e non si può applicare. Chiedi una modifica più piccola.</Avviso> : null}
      {v.ricordi?.length ? <RicordiProposti ricordi={v.ricordi} onFatto={(r) => fare.tolto(v.chiave, r)} /> : null}
      <View style={s.azioni}>
        <Tasto nome={copiata ? 'fatto' : 'copia'} etichetta={copiata ? 'Copiato' : 'Copia la risposta'} misura={19} colore={copiata ? colori.azzurro : colori.tenue} onPress={() => fare.copia(v)} />
        <Tasto nome={letta ? 'ferma' : 'ascolta'} etichetta={letta ? 'Ferma la lettura' : 'Ascolta la risposta'} misura={20} colore={letta ? colori.azzurro : colori.tenue} onPress={() => fare.ascolta(v)} />
        {attiva && v.modello?.includes(' · ') ? <Tasto nome="rifai" etichetta="Rifai con un’altra AI" misura={19} colore={colori.tenue} onPress={fare.rifai} /> : null}
        {v.modello ? <Testo tipo="nota" numberOfLines={1} style={{ fontSize: 13, flexShrink: 1, marginLeft: 6 }}>{v.modello}</Testo> : null}
      </View>
    </View>
  );
});

function Tasto({ nome, etichetta, onPress, colore, misura }: { nome: Parameters<typeof Icona>[0]['nome']; etichetta: string; onPress: () => void; colore?: string; misura?: number }) {
  return <Pressable role="button" aria-label={etichetta} onPress={onPress} style={({ pressed }) => [s.tasto, pressed && { opacity: 0.6 }]}><Icona nome={nome} colore={colore} misura={misura} /></Pressable>;
}

const s = StyleSheet.create({
  colonna: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 18 },
  testata: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, height: 52 },
  sceltaModello: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 12 },
  tasto: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  mio: { alignSelf: 'flex-end', maxWidth: '86%', backgroundColor: '#2A0A21', borderRadius: 20, borderBottomRightRadius: 5, paddingHorizontal: 16, paddingVertical: 11 },
  fonte: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  pastiglia: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, maxWidth: '80%', paddingHorizontal: 12, borderWidth: 1, borderColor: colori.azzurro, borderRadius: 17 },
  composizione: { flexDirection: 'row', alignItems: 'flex-end', borderWidth: 1, borderColor: colori.bordo, borderRadius: 27, backgroundColor: colori.superficie, paddingLeft: 4, paddingRight: 5, paddingVertical: 4 },
  // Senza kerning e legature il browser può spezzare anche parole molto lunghe
  // senza ricalcolare la forma dell’intera parola per ogni riga.
  ingresso: { flex: 1, color: colori.testo, fontFamily: caratteri.corpo, fontSize: 17, lineHeight: 22, maxHeight: 150, paddingVertical: 11, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none', fieldSizing: 'content', fontKerning: 'none', fontVariantLigatures: 'none' } as object) : {}) },
  tondo: { width: 42, height: 42, margin: 1, marginLeft: 4, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  trascrivo: { flex: 1, color: colori.tenue, lineHeight: 44 },
  fondo: { position: 'absolute', bottom: 10, alignSelf: 'center', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colori.superficie, borderWidth: 1, borderColor: colori.bordo },
  fonti: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sito: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 18, backgroundColor: colori.superficie, borderWidth: 1, borderColor: colori.bordo, maxWidth: '100%' },
  periodo: { fontSize: 13, paddingTop: 16, paddingBottom: 4, paddingLeft: 10 },
  velo: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.72)' },
  cassetto: { position: 'absolute', left: 0, top: 0, bottom: 0, width: '84%', maxWidth: 340, backgroundColor: colori.superficie },
  /** La scelta dell'AI si apre dove si tocca, sotto il nome in alto (richiesta di Gian, 29/12/2026). */
  tendina: { position: 'absolute', right: 0, maxHeight: '70%', maxWidth: 360, width: '92%', marginHorizontal: 'auto', backgroundColor: colori.superficie, borderRadius: 20, borderWidth: 1, borderColor: colori.bordo, paddingHorizontal: 20, paddingVertical: 14 },
  foglio: { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '82%', maxWidth: 520, width: '100%', marginHorizontal: 'auto', backgroundColor: colori.superficie, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 36 },
  cronologia: { flex: 1, padding: 16, gap: 4 },
  rigaTitolo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  voceMenu: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  riga: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, paddingLeft: 10 },
  azioni: { flexDirection: 'row', alignItems: 'center', marginLeft: -12 },
  cerca: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: colori.bordo, paddingLeft: 12, marginBottom: 6 },
  ingressoCerca: { flex: 1, color: colori.testo, fontFamily: caratteri.corpo, fontSize: 16, minHeight: 42, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) },
  pallino: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: colori.tenue },
});
