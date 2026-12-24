import { useRouter, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colori } from '@/lib/tema';
import { Testo } from './Base';
import { Icona } from './Icona';

export function Pagina({ titolo, indietro, children }: { titolo: string; indietro: Href; children: ReactNode }) {
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colori.nero }}>
      <ScrollView contentContainerStyle={s.pagina}>
        <Pressable role="button" aria-label="Indietro" onPress={() => (router.canGoBack() ? router.back() : router.replace(indietro))} style={s.indietro}><Icona nome="indietro" /></Pressable>
        <Testo tipo="titolo" role="heading">{titolo}</Testo>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Sezione({ titolo, children }: { titolo: string; children: ReactNode }) {
  return <View style={s.sezione}><Testo tipo="medio" role="heading" aria-level={2} style={{ color: colori.azzurro }}>{titolo}</Testo>{children}</View>;
}

const s = StyleSheet.create({
  pagina: { padding: 20, paddingTop: 4, paddingBottom: 48, gap: 24, width: '100%', maxWidth: 620, alignSelf: 'center' },
  indietro: { width: 44, height: 44, marginLeft: -10, justifyContent: 'center', alignItems: 'center' },
  sezione: { gap: 14, borderTopWidth: 1, borderColor: colori.bordo, paddingTop: 18 },
});
