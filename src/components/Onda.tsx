import { useAudioRecorderState, type AudioRecorder } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { altezza } from '@/lib/ascolto';
import { colori } from '@/lib/tema';
import { Testo } from './Base';

const BARRE = 26;
const PASSO_MS = 100;

/** Il livello della voce mentre si detta: si vede subito se il microfono sente. A parte, per non ridisegnare la chat. */
export function Onda({ registratore, onLivello }: { registratore: AudioRecorder; onLivello: (db: number) => void }) {
  const { metering, durationMillis } = useAudioRecorderState(registratore, PASSO_MS);
  const [inizio] = useState(Date.now);
  const livelli = useRef<number[]>(Array(BARRE).fill(0));
  const [, disegna] = useState(0);
  useEffect(() => {
    livelli.current = [...livelli.current.slice(1), altezza(metering)];
    if (metering !== undefined) onLivello(metering);
    disegna((n) => n + 1);
  }, [metering, durationMillis, onLivello]);
  const s = Math.floor((Date.now() - inizio) / 1000);
  return (
    <View style={st.riga}>
      <View role="status" aria-label="Ti ascolto" style={st.onda}>
        {livelli.current.map((l, i) => <View key={i} style={[st.barra, { height: 4 + l * 24, opacity: 0.35 + l * 0.65 }]} />)}
      </View>
      <Testo tipo="nota" aria-hidden style={{ fontVariant: ['tabular-nums'] }}>{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</Testo>
    </View>
  );
}

const st = StyleSheet.create({
  riga: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: 44, paddingRight: 6 },
  onda: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 30, overflow: 'hidden' },
  barra: { width: 3, borderRadius: 2, backgroundColor: colori.azzurro },
});
