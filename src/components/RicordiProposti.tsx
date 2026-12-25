import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { salvaProposta, type RicordoProposto } from '@/lib/ricordi';
import { colori } from '@/lib/tema';
import { Avviso, Bottone, Testo } from './Base';

/** L'AI ha suggerito, l'utente decide. Finché non si preme Ricorda non viene salvato nulla. */
export function RicordiProposti({ ricordi, onFatto }: { ricordi: RicordoProposto[]; onFatto: (r: RicordoProposto) => void }) {
  const [attesa, setAttesa] = useState<RicordoProposto | null>(null);
  const [errore, setErrore] = useState('');
  const salva = async (r: RicordoProposto) => {
    if (attesa) return;
    setAttesa(r); setErrore('');
    try { await salvaProposta(r); onFatto(r); }
    catch (e) { setErrore(e instanceof Error ? e.message : 'Ricordo non salvato. Riprova.'); }
    setAttesa(null);
  };
  return (
    <View style={s.scheda}>
      <Testo tipo="medio">Lo metto in memoria?</Testo>
      {ricordi.map((r) => (
        <View key={r.testo} style={{ gap: 10 }}>
          {r.prima ? <Testo tipo="nota" style={{ textDecorationLine: 'line-through' }}>{r.prima}</Testo> : null}
          <Testo>{r.testo}</Testo>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Bottone testo={r.prima ? 'Aggiorna' : 'Ricorda'} variante="linea" onPress={() => salva(r)} attesa={attesa === r} />
            <Bottone testo="No" variante="testo" onPress={() => onFatto(r)} />
          </View>
        </View>
      ))}
      {errore ? <Avviso>{errore}</Avviso> : null}
    </View>
  );
}

const s = StyleSheet.create({
  scheda: { gap: 14, borderWidth: 1, borderColor: colori.bordo, borderRadius: 18, padding: 16, backgroundColor: colori.superficie },
});
