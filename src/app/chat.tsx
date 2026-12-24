import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avviso, Bottone, Testo } from '@/components/Base';
import { Icona } from '@/components/Icona';
import { Markdown } from '@/components/Markdown';
import { Sfera } from '@/components/Sfera';
import { chiedi, type Messaggio } from '@/lib/api';
import { useStato } from '@/lib/stato';
import { supabase } from '@/lib/supabase';
import { caratteri, colori } from '@/lib/tema';

type Conversazione = { id: string; titolo: string };
type Voce = Messaggio & { chiave: string };
const SPUNTI = ['Riassumi un testo che ti incollo', 'Scrivi una mail di sollecito gentile', 'Spiegami un argomento da zero'];
let contatore = 0;
const voce = (m: Messaggio): Voce => ({ ...m, chiave: `m${++contatore}` });

export default function Chat() {
  const router = useRouter();
  const larga = useWindowDimensions().width >= 900;
  const { preferenze, imposta, account } = useStato();
  const [elenco, setElenco] = useState<Conversazione[]>([]);
  const [attuale, setAttuale] = useState<string | null>(null);
  const [messaggi, setMessaggi] = useState<Voce[]>([]);
  const [bozza, setBozza] = useState('');
  const [attesa, setAttesa] = useState(false);
  const [errore, setErrore] = useState('');
  const [pannello, setPannello] = useState<'cronologia' | 'modelli' | null>(null);
  const lista = useRef<FlatList<Voce>>(null);
  const interruttore = useRef<AbortController | null>(null);

  const caricaElenco = useCallback(async () => {
    const { data } = await supabase().from('conversazioni').select('id,titolo').order('aggiornata_il', { ascending: false }).limit(100);
    if (data) setElenco(data);
  }, []);
  useEffect(() => { caricaElenco().catch(() => {}); return () => interruttore.current?.abort(); }, [caricaElenco]);

  const nuova = () => {
    interruttore.current?.abort();
    setAttuale(null); setMessaggi([]); setErrore(''); setPannello(null);
  };
  const apri = async (id: string) => {
    nuova(); setAttuale(id);
    const { data, error } = await supabase().from('messaggi').select('ruolo,testo,modello').eq('conversazione', id).order('id');
    if (error) setErrore('Non riesco ad aprire questa chat. Riprova.');
    else setMessaggi((data as Messaggio[]).map(voce));
  };
  const elimina = async (id: string) => {
    const { error } = await supabase().from('conversazioni').delete().eq('id', id);
    if (error) { setErrore('Chat non eliminata. Riprova.'); return; }
    setElenco((e) => e.filter((c) => c.id !== id));
    if (id === attuale) nuova();
  };

  /** Chiede la risposta per la cronologia data; l'ultima voce è sempre dell'utente. */
  const genera = async (cronologia: Voce[], conversazione: string | null) => {
    const c = new AbortController();
    interruttore.current = c;
    setAttesa(true); setErrore('');
    try {
      const r = await chiedi(cronologia, {
        consensoDati: preferenze.consensoDati, signal: c.signal,
        modello: preferenze.modello === 'auto' ? undefined : preferenze.modello,
      });
      const etichetta = `${r.modello} · ${r.fornitore}`;
      if (!c.signal.aborted) setMessaggi([...cronologia, voce({ ruolo: 'assistant', testo: r.testo, modello: etichetta })]);
      if (conversazione) {
        const { error } = await supabase().from('messaggi').insert({ conversazione, ruolo: 'assistant', testo: r.testo, modello: etichetta });
        if (error && !c.signal.aborted) setErrore('Risposta ricevuta ma non salvata nella cronologia.');
      }
    } catch (e) {
      if (!c.signal.aborted) setErrore(e instanceof Error ? e.message : 'Qualcosa non ha funzionato. Riprova.');
    } finally {
      if (interruttore.current === c) { interruttore.current = null; setAttesa(false); }
    }
  };

  const invia = async (contenuto = bozza) => {
    const testo = contenuto.trim();
    if (!testo || attesa) return;
    const cronologia = [...messaggi, voce({ ruolo: 'user', testo })];
    setBozza(''); setMessaggi(cronologia); setErrore(''); setAttesa(true);
    let id = attuale;
    try {
      const db = supabase();
      if (!id) {
        const { data } = await db.from('conversazioni').insert({ titolo: testo.replace(/\s+/g, ' ').slice(0, 60) }).select('id').single();
        id = data?.id ?? null;
        if (id) setAttuale(id);
      } else {
        await db.from('conversazioni').update({ aggiornata_il: new Date().toISOString() }).eq('id', id);
      }
      if (id) await db.from('messaggi').insert({ conversazione: id, ruolo: 'user', testo });
      caricaElenco().catch(() => {});
    } catch { /* senza cronologia la chat funziona comunque */ }
    await genera(cronologia, id);
  };

  const cronologia = (
    <View style={s.cronologia}>
      <View style={s.rigaTitolo}>
        <Testo tipo="titolo" style={{ fontSize: 22 }}>Gian AI</Testo>
        {!larga && <Tasto nome="chiudi" etichetta="Chiudi cronologia" onPress={() => setPannello(null)} />}
      </View>
      <Pressable role="button" onPress={nuova} style={s.voceMenu}><Icona nome="nuova" colore={colori.fucsia} /><Testo tipo="medio">Nuova chat</Testo></Pressable>
      <FlatList data={elenco} keyExtractor={(c) => c.id} style={{ flex: 1 }}
        ListEmptyComponent={<Testo tipo="nota" style={{ paddingVertical: 12 }}>Le tue chat compariranno qui.</Testo>}
        renderItem={({ item }) => (
          <View style={[s.riga, item.id === attuale && { backgroundColor: colori.bordo }]}>
            <Pressable role="button" onPress={() => apri(item.id)} style={{ flex: 1, paddingVertical: 11 }}><Testo numberOfLines={1}>{item.titolo}</Testo></Pressable>
            <Tasto nome="elimina" etichetta={`Elimina ${item.titolo}`} colore={colori.tenue} misura={19} onPress={() => elimina(item.id)} />
          </View>
        )} />
      <Pressable role="button" onPress={() => { setPannello(null); router.push('/impostazioni'); }} style={s.voceMenu}><Icona nome="impostazioni" /><Testo tipo="medio">Impostazioni</Testo></Pressable>
    </View>
  );

  const scelte = [{ id: 'auto', etichetta: 'Automatico' }, ...(account?.modelli ?? [])];
  const scelto = scelte.find((m) => m.id === preferenze.modello) ?? scelte[0];

  return (
    <SafeAreaView style={{ flex: 1, flexDirection: 'row', backgroundColor: colori.nero }}>
      {larga && <View style={{ width: 288, borderRightWidth: 1, borderColor: colori.bordo }}>{cronologia}</View>}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.testata}>
          {larga ? <View style={{ width: 44 }} /> : <Tasto nome="menu" etichetta="Apri cronologia" onPress={() => setPannello('cronologia')} />}
          <Pressable role="button" aria-label={`Modello: ${scelto.etichetta}. Cambia`} onPress={() => setPannello('modelli')} style={s.sceltaModello}>
            <Testo tipo="medio">{scelto.etichetta}</Testo><Icona nome="giu" misura={18} colore={colori.tenue} />
          </Pressable>
          <Tasto nome="nuova" etichetta="Nuova chat" onPress={nuova} />
        </View>

        <FlatList ref={lista} data={messaggi} keyExtractor={(m) => m.chiave} style={{ flex: 1 }} keyboardShouldPersistTaps="handled"
          contentContainerStyle={[s.colonna, { flexGrow: 1, paddingVertical: 20, gap: 26 }, !messaggi.length && { justifyContent: 'center' }]}
          onContentSizeChange={() => messaggi.length && lista.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={attuale ? undefined : (
            <View style={{ gap: 24 }}>
              <Sfera dimensione={132} />
              <Testo tipo="titolo" role="heading">Da dove partiamo?</Testo>
              <View>{SPUNTI.map((t) => (
                <Pressable key={t} role="button" onPress={() => setBozza(`${t}: `)} style={s.spunto}><Testo style={{ color: colori.azzurro }}>{t}</Testo></Pressable>
              ))}</View>
            </View>
          )}
          renderItem={({ item }) => item.ruolo === 'user'
            ? <View style={s.mio}><Testo selectable>{item.testo}</Testo></View>
            : <View style={{ gap: 10 }}><Markdown testo={item.testo} />{item.modello ? <Testo tipo="nota" style={{ fontSize: 13 }}>{item.modello}</Testo> : null}</View>}
          ListFooterComponent={
            <View style={{ gap: 12 }}>
              {attesa && <View role="status" aria-label="Gian AI sta rispondendo"><Sfera dimensione={44} fase="pensa" /></View>}
              {errore ? <><Avviso>{errore}</Avviso>{!attesa && messaggi.at(-1)?.ruolo === 'user' && (
                <View style={{ alignSelf: 'flex-start' }}><Bottone testo="Riprova" variante="linea" onPress={() => genera(messaggi, attuale)} /></View>)}</> : null}
            </View>} />

        <View style={[s.colonna, { paddingBottom: 12, paddingTop: 6 }]}>
          <View style={s.composizione}>
            <TextInput aria-label="Messaggio" value={bozza} onChangeText={setBozza} placeholder="Scrivi a Gian AI" placeholderTextColor={colori.tenue} selectionColor={colori.fucsia}
              multiline maxLength={12_000} style={s.ingresso}
              onKeyPress={(e) => {
                const n = e.nativeEvent as { key: string; shiftKey?: boolean; isComposing?: boolean };
                if (Platform.OS === 'web' && larga && n.key === 'Enter' && !n.shiftKey && !n.isComposing) { e.preventDefault(); invia(); }
              }} />
            {attesa ? <Tasto nome="ferma" etichetta="Interrompi" onPress={() => { interruttore.current?.abort(); }} />
              : bozza.trim() ? <Pressable role="button" aria-label="Invia" onPress={() => invia()} style={s.invia}><Icona nome="invia" colore={colori.nero} /></Pressable>
              : <Tasto nome="voce" etichetta="Parla con Gian AI" colore={colori.azzurro} onPress={() => router.push('/voce')} />}
          </View>
          <Testo tipo="nota" style={{ fontSize: 12, textAlign: 'center', paddingTop: 6 }}>Gian AI può sbagliare: verifica le informazioni importanti.</Testo>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={pannello !== null && !(larga && pannello === 'cronologia')} transparent animationType="fade" onRequestClose={() => setPannello(null)}>
        <Pressable aria-label="Chiudi" style={s.velo} onPress={() => setPannello(null)} />
        {pannello === 'cronologia' ? <SafeAreaView style={s.cassetto}>{cronologia}</SafeAreaView> : (
          <View style={s.foglio}>
            <Testo tipo="medio" style={{ paddingBottom: 8 }}>Chi risponde</Testo>
            {scelte.map((m) => (
              <Pressable key={m.id} role="radio" aria-checked={m.id === scelto.id} onPress={() => { imposta({ modello: m.id }); setPannello(null); }} style={s.voceMenu}>
                <View style={[s.pallino, m.id === scelto.id && { backgroundColor: colori.fucsia, borderColor: colori.fucsia }]} />
                <Testo>{m.etichetta}</Testo>
              </Pressable>
            ))}
            <Testo tipo="nota" style={{ paddingTop: 8 }}>In automatico scelgo in base alla domanda. Se il modello indicato è occupato, risponde un altro.</Testo>
          </View>
        )}
      </Modal>
    </SafeAreaView>
  );
}

function Tasto({ nome, etichetta, onPress, colore, misura }: { nome: Parameters<typeof Icona>[0]['nome']; etichetta: string; onPress: () => void; colore?: string; misura?: number }) {
  return <Pressable role="button" aria-label={etichetta} onPress={onPress} style={({ pressed }) => [s.tasto, pressed && { opacity: 0.6 }]}><Icona nome={nome} colore={colore} misura={misura} /></Pressable>;
}

const s = StyleSheet.create({
  colonna: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 18 },
  testata: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, height: 52 },
  sceltaModello: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 12 },
  tasto: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  mio: { alignSelf: 'flex-end', maxWidth: '86%', backgroundColor: '#2A0A21', borderRadius: 20, borderBottomRightRadius: 5, paddingHorizontal: 16, paddingVertical: 11 },
  spunto: { minHeight: 48, justifyContent: 'center', borderTopWidth: 1, borderColor: colori.bordo },
  composizione: { flexDirection: 'row', alignItems: 'flex-end', borderWidth: 1, borderColor: colori.bordo, borderRadius: 27, backgroundColor: colori.superficie, paddingLeft: 18, paddingRight: 5, paddingVertical: 4 },
  ingresso: { flex: 1, color: colori.testo, fontFamily: caratteri.corpo, fontSize: 16, lineHeight: 22, maxHeight: 150, paddingVertical: 11, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none', fieldSizing: 'content' } as object) : {}) },
  invia: { width: 42, height: 42, margin: 1, borderRadius: 21, backgroundColor: colori.fucsia, alignItems: 'center', justifyContent: 'center' },
  velo: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.72)' },
  cassetto: { position: 'absolute', left: 0, top: 0, bottom: 0, width: '84%', maxWidth: 340, backgroundColor: colori.superficie },
  foglio: { position: 'absolute', left: 0, right: 0, bottom: 0, maxWidth: 520, width: '100%', marginHorizontal: 'auto', backgroundColor: colori.superficie, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 36 },
  cronologia: { flex: 1, padding: 16, gap: 4 },
  rigaTitolo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  voceMenu: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  riga: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, paddingLeft: 10 },
  pallino: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: colori.tenue },
});
