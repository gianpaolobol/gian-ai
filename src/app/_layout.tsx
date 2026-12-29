import { InstrumentSans_400Regular } from '@expo-google-fonts/instrument-sans/400Regular';
import { InstrumentSans_600SemiBold } from '@expo-google-fonts/instrument-sans/600SemiBold';
import { Syne_700Bold } from '@expo-google-fonts/syne/700Bold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import Head from 'expo-router/head';
import { StatusBar } from 'expo-status-bar';
import { identita } from '@/lib/identita';
import { Fragment, useEffect } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FornitoreStato, useStato } from '@/lib/stato';
import { colori } from '@/lib/tema';

/** Il navigatore resta montato anche mentre si legge la sessione: così l'indirizzo richiesto non va perso. */
function Rotte({ caratteriPronti }: { caratteriPronti: boolean }) {
  const { pronto, sessione, preferenze } = useStato();
  const visibile = pronto && caratteriPronti;
  const dentro = Boolean(sessione);
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colori.nero }, animation: 'fade' }}
      screenLayout={({ children }) => (visibile ? <Fragment key={identita().numero}>{children}</Fragment> : <View style={{ flex: 1, backgroundColor: colori.nero }} />)}>
      <Stack.Screen name="index" />
      <Stack.Screen name="dati" />
      <Stack.Protected guard={!pronto || (!dentro && !preferenze.benvenuto)}><Stack.Screen name="benvenuto" /></Stack.Protected>
      <Stack.Protected guard={!pronto || !dentro}><Stack.Screen name="accesso" /></Stack.Protected>
      <Stack.Protected guard={!pronto || dentro}>
        <Stack.Screen name="chat" />
        <Stack.Screen name="voce" />
        <Stack.Screen name="impostazioni" />
        <Stack.Screen name="memoria" />
        <Stack.Screen name="classifica" />
        <Stack.Screen name="abilita" />
        <Stack.Screen name="browser" />
        <Stack.Screen name="locale" />
        <Stack.Screen name="password" />
        <Stack.Screen name="abbonamenti" />
      </Stack.Protected>
    </Stack>
  );
}

export default function Radice() {
  const [caricati, errore] = useFonts({ Syne_700Bold, InstrumentSans_400Regular, InstrumentSans_600SemiBold });
  useEffect(() => { if (Platform.OS === 'web') document.documentElement.lang = 'it'; }, []);
  return (
    <SafeAreaProvider style={{ backgroundColor: colori.nero }}>
      {Platform.OS === 'web' ? (
        <Head>
          <title>Gian AI</title>
          <meta name="theme-color" content={colori.nero} />
          <link rel="manifest" href="/manifest.webmanifest" />
          <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
          <meta name="apple-mobile-web-app-capable" content="yes" />
          <meta name="apple-mobile-web-app-title" content="Gian AI" />
          <meta name="apple-mobile-web-app-status-bar-style" content="black" />
          <style>{'html,body{background:#000;color-scheme:dark}:focus-visible{outline:2px solid #82EAFF;outline-offset:2px}[data-interno]:focus-visible{outline:none}:has(>[data-interno]:focus-visible){outline:2px solid #82EAFF}'}</style>
        </Head>
      ) : null}
      <StatusBar style="light" />
      <FornitoreStato><Rotte caratteriPronti={Boolean(caricati || errore)} /></FornitoreStato>
    </SafeAreaProvider>
  );
}
