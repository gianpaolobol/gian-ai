import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bottone, Testo } from '@/components/Base';
import { Sfera } from '@/components/Sfera';
import { useStato } from '@/lib/stato';
import { colori } from '@/lib/tema';

export default function Benvenuto() {
  const { preferenze, imposta } = useStato();
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colori.nero }}>
      <ScrollView contentContainerStyle={s.pagina}>
        <View style={{ alignItems: 'center' }}><Sfera dimensione={220} /></View>
        <View style={{ gap: 12 }}>
          <Testo tipo="titolo" role="heading" style={{ fontSize: 40, lineHeight: 44 }}>Gian AI</Testo>
          <Testo style={{ fontSize: 18, lineHeight: 26 }}>Scrivi o parla. Per ogni domanda sceglie il modello più adatto e, se uno è occupato, passa al successivo.</Testo>
        </View>
        <View style={s.scelta}>
          <View style={{ flex: 1, gap: 4 }}>
            <Testo tipo="medio">Usa anche i modelli che imparano dai messaggi</Testo>
            <Testo tipo="nota">Hai più modelli a disposizione, ma alcuni fornitori possono usare ciò che scrivi per addestrarli. Puoi cambiare idea nelle impostazioni.</Testo>
          </View>
          <Switch aria-label="Usa anche i modelli che imparano dai messaggi" value={preferenze.consensoDati} onValueChange={(v) => imposta({ consensoDati: v })}
            trackColor={{ true: colori.fucsia, false: colori.bordo }} thumbColor={colori.testo} />
        </View>
        <Bottone testo="Inizia" onPress={() => { imposta({ benvenuto: true }); router.replace('/accesso'); }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  pagina: { flexGrow: 1, justifyContent: 'center', gap: 28, padding: 24, width: '100%', maxWidth: 480, alignSelf: 'center' },
  scelta: { flexDirection: 'row', gap: 16, alignItems: 'center', borderTopWidth: 1, borderBottomWidth: 1, borderColor: colori.bordo, paddingVertical: 18 },
});
