import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, type TextInputProps, type TextProps, View } from 'react-native';
import { caratteri, colori } from '@/lib/tema';

export function Testo({ tipo = 'corpo', style, ...p }: TextProps & { tipo?: 'titolo' | 'corpo' | 'medio' | 'nota' }) {
  return <Text {...p} style={[s[tipo], style]} />;
}

export function Bottone({ testo, onPress, variante = 'pieno', disabilitato, attesa, etichetta }: {
  testo: string; etichetta?: string; onPress?: () => void; variante?: 'pieno' | 'linea' | 'testo' | 'pericolo'; disabilitato?: boolean; attesa?: boolean;
}) {
  const fermo = disabilitato || attesa;
  const tinta = variante === 'pieno' ? colori.nero : variante === 'pericolo' ? colori.errore : colori.testo;
  return (
    <Pressable role="button" aria-label={etichetta} aria-disabled={fermo} disabled={fermo} onPress={onPress}
      style={({ pressed }) => [s.bottone, s[variante], fermo && !attesa && { opacity: 0.4 }, pressed && { opacity: 0.75 }]}>
      {attesa ? <ActivityIndicator color={tinta} /> : <Testo tipo="medio" style={{ color: tinta }}>{testo}</Testo>}
    </Pressable>
  );
}

export function Campo({ etichetta, style, ...p }: TextInputProps & { etichetta: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Testo tipo="nota">{etichetta}</Testo>
      <TextInput aria-label={etichetta} placeholderTextColor={colori.tenue} selectionColor={colori.fucsia} {...p} style={[s.campo, style]} />
    </View>
  );
}

export function Avviso({ children, tono = 'errore' }: { children: ReactNode; tono?: 'errore' | 'info' }) {
  return <Testo role="alert" style={{ color: tono === 'errore' ? colori.errore : colori.azzurro }}>{children}</Testo>;
}

const s = StyleSheet.create({
  titolo: { fontFamily: caratteri.titolo, color: colori.testo, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  corpo: { fontFamily: caratteri.corpo, color: colori.testo, fontSize: 16, lineHeight: 24 },
  medio: { fontFamily: caratteri.medio, color: colori.testo, fontSize: 16, lineHeight: 22 },
  nota: { fontFamily: caratteri.corpo, color: colori.tenue, fontSize: 14, lineHeight: 20 },
  bottone: { minHeight: 52, borderRadius: 26, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center' },
  pieno: { backgroundColor: colori.fucsia },
  linea: { borderWidth: 1, borderColor: colori.bordo },
  testo: { minHeight: 44 },
  pericolo: { borderWidth: 1, borderColor: colori.errore },
  campo: { fontFamily: caratteri.corpo, fontSize: 17, color: colori.testo, minHeight: 54, borderRadius: 14, borderWidth: 1, borderColor: colori.bordo, backgroundColor: colori.superficie, paddingHorizontal: 16 },
});
