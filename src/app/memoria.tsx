import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avviso, Bottone, Campo, Testo } from '@/components/Base';
import { Icona } from '@/components/Icona';
import { Pagina, Sezione } from '@/components/Pagina';
import { RICORDO_MAX, aggiungiRicordi, cambiaRicordo, elencaRicordi, eliminaRicordo, svuotaMemoria, type Ricordo, type TipoRicordo } from '@/lib/ricordi';
import { useStato } from '@/lib/stato';
import { colori } from '@/lib/tema';

const TIPI: { tipo: TipoRicordo; nome: string; titolo: string; nota: string }[] = [
  { tipo: 'regola', nome: 'Regola', titolo: 'Regole', nota: 'Come vuoi che lavori. Valgono sempre.' },
  { tipo: 'fatto', nome: 'Fatto', titolo: 'Fatti', nota: 'Per distinguere i progetti, inizia un fatto con [solo progetto: alfa] e la domanda con [progetto: alfa]. Usa nomi singoli senza spazi o accenti. Se il progetto è riconosciuto, si escludono i fatti marcati per altri progetti. Senza selezione i fatti restano generali. Non usare il prefisso per vincoli personali o dati riservati.' },
];
type Bozza = { id?: number; tipo: TipoRicordo; testo: string };

export default function Memoria() {
  const { preferenze, imposta } = useStato();
  const [ricordi, setRicordi] = useState<Ricordo[] | null>(null);
  const [bozza, setBozza] = useState<Bozza | null>(null);
  const [errore, setErrore] = useState('');
  const [esito, setEsito] = useState('');
  const [attesa, setAttesa] = useState(false);
  const [conferma, setConferma] = useState(false);

  const carica = useCallback(async () => { setRicordi(await elencaRicordi()); }, []);
  useFocusEffect(useCallback(() => { carica().catch((e) => setErrore(e.message)); }, [carica]));

  const fai = async (azione: () => Promise<string>) => {
    if (attesa) return;
    setAttesa(true); setErrore(''); setEsito('');
    try { const detto = await azione(); await carica(); setBozza(null); setConferma(false); setEsito(detto); }
    catch (e) { setErrore(e instanceof Error ? e.message : 'Qualcosa non ha funzionato. Riprova.'); }
    setAttesa(false);
  };
  const salva = () => bozza && fai(async () => {
    if (bozza.id) { await cambiaRicordo(bozza.id, bozza.tipo, bozza.testo.replace(/\s+/g, ' ').trim()); return 'Ricordo aggiornato.'; }
    const n = await aggiungiRicordi(bozza.tipo, bozza.testo);
    return n === 0 ? 'Lo ricordavo già.' : n === 1 ? 'Ricordo salvato.' : `${n} ricordi salvati.`;
  });
  const copia = () => fai(async () => {
    const testo = TIPI.map((t) => `${t.titolo}\n${(ricordi ?? []).filter((r) => r.tipo === t.tipo).map((r) => `- ${r.testo}`).join('\n')}`).join('\n\n');
    if (!(await Clipboard.setStringAsync(testo).catch(() => false))) throw new Error('Copia non riuscita.');
    return 'Memoria copiata.';
  });

  const modulo = bozza ? (
    <View style={s.scheda}>
      <View role="radiogroup" style={{ flexDirection: 'row', gap: 10 }}>
        {TIPI.map((t) => (
          <Pressable key={t.tipo} role="radio" aria-label={t.nome} aria-checked={bozza.tipo === t.tipo} onPress={() => setBozza({ ...bozza, tipo: t.tipo })} style={[s.scelta, bozza.tipo === t.tipo && { borderColor: colori.fucsia }]}>
            <Testo tipo="medio" style={{ color: bozza.tipo === t.tipo ? colori.testo : colori.tenue }}>{t.nome}</Testo>
          </Pressable>
        ))}
      </View>
      <Campo etichetta={bozza.id ? 'Ricordo' : 'Cosa devo ricordare? Uno per riga'} value={bozza.testo} onChangeText={(testo) => setBozza({ ...bozza, testo })} multiline
        maxLength={bozza.id ? RICORDO_MAX : 12_000} style={{ minHeight: 96, paddingVertical: 14, textAlignVertical: 'top' }} />
      <Bottone testo="Salva" onPress={salva} attesa={attesa} disabilitato={!bozza.testo.trim()} />
      {bozza.id ? <Bottone testo="Cancella questo ricordo" variante="pericolo" onPress={() => fai(async () => { await eliminaRicordo(bozza.id!); return 'Ricordo cancellato.'; })} /> : null}
      <Bottone testo="Annulla" variante="testo" onPress={() => setBozza(null)} />
    </View>
  ) : null;

  return (
    <Pagina titolo="Memoria" indietro="/chat">
      <Testo tipo="nota">Quello che Gian AI sa di te. È tua: resta la stessa qualunque AI risponda, e nulla ci entra senza il tuo sì. I ricordi utili a una risposta arrivano all’AI che la scrive, quindi non metterci password o dati delicati.</Testo>
      {preferenze.memoria ? null : (
        <View style={{ gap: 12 }}><Avviso tono="info">La memoria è spenta: le AI non la ricevono.</Avviso><Bottone testo="Accendi la memoria" variante="linea" onPress={() => imposta({ memoria: true })} /></View>
      )}
      {errore ? <Avviso>{errore}</Avviso> : null}
      {esito ? <Testo role="status" style={{ color: colori.azzurro }}>{esito}</Testo> : null}
      {bozza && !bozza.id ? modulo : <Bottone testo="Aggiungi" onPress={() => { setEsito(''); setErrore(''); setBozza({ tipo: 'fatto', testo: '' }); }} />}
      {ricordi ? TIPI.map((t) => {
        const suoi = ricordi.filter((r) => r.tipo === t.tipo);
        return (
          <Sezione key={t.tipo} titolo={t.titolo}>
            <Testo tipo="nota">{t.nota}</Testo>
            {suoi.length ? suoi.map((r) => (bozza?.id === r.id ? <View key={r.id}>{modulo}</View> : (
              <Pressable key={r.id} role="button" aria-label={`Modifica: ${r.testo}`} onPress={() => { setEsito(''); setErrore(''); setBozza(r); }} style={s.riga}>
                <Testo style={{ flex: 1 }}>{r.testo}</Testo><Icona nome="altro" colore={colori.tenue} misura={20} />
              </Pressable>
            ))) : <Testo tipo="nota">Ancora niente.</Testo>}
          </Sezione>
        );
      }) : null}
      {ricordi?.length ? (
        <Sezione titolo="Tutta la memoria">
          <Bottone testo="Copia tutto" variante="linea" onPress={copia} />
          {conferma ? (
            <>
              <Testo>{ricordi.length === 1 ? 'L’unico ricordo verrà cancellato' : `Tutti i ${ricordi.length} ricordi verranno cancellati`} per sempre. Le chat restano.</Testo>
              <Bottone testo="Cancella definitivamente" variante="pericolo" attesa={attesa} onPress={() => fai(async () => { await svuotaMemoria(); return 'Memoria cancellata.'; })} />
              <Bottone testo="Annulla" variante="testo" onPress={() => setConferma(false)} />
            </>
          ) : <Bottone testo="Cancella tutto" variante="testo" onPress={() => setConferma(true)} />}
        </Sezione>
      ) : null}
    </Pagina>
  );
}

const s = StyleSheet.create({
  scheda: { gap: 14, borderWidth: 1, borderColor: colori.bordo, borderRadius: 18, padding: 16, backgroundColor: colori.superficie },
  scelta: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colori.bordo, borderRadius: 22 },
  riga: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 8 },
});
