import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bottone, Testo } from '@/components/Base';
import { Sfera } from '@/components/Sfera';
import { useStato } from '@/lib/stato';
import { colori } from '@/lib/tema';

export default function Benvenuto() {
  const { imposta } = useStato();
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colori.nero }}>
      <ScrollView contentContainerStyle={s.pagina}>
        <View style={{ alignItems: 'center', gap: 28 }}>
          <Sfera dimensione={220} />
          <Testo tipo="titolo" role="heading" style={{ fontSize: 44, lineHeight: 50, textAlign: 'center' }}>Gian AI</Testo>
        </View>
        <Bottone testo="Inizia" onPress={() => { imposta({ benvenuto: true }); router.replace('/accesso'); }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  pagina: { flexGrow: 1, justifyContent: 'center', gap: 56, padding: 24, width: '100%', maxWidth: 480, alignSelf: 'center' },
});
