import { useEffect, useId, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { colori } from '@/lib/tema';

export type FaseSfera = 'riposo' | 'ascolto' | 'pensa' | 'parla';
const GIRO: Record<FaseSfera, number> = { riposo: 14_000, ascolto: 7_000, pensa: 1_800, parla: 5_000 };
const RESPIRO: Record<FaseSfera, number> = { riposo: 0.025, ascolto: 0.02, pensa: 0.04, parla: 0.07 };
const nativo = Platform.OS !== 'web';

/** Un bordo al neon: buio al centro, luce concentrata su un lato. */
function Alone({ colore, id, dx, dy }: { colore: string; id: string; dx: number; dy: number }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 200 200">
      <Defs>
        <RadialGradient id={id} cx={100 + dx} cy={100 + dy} r="98" fx={100 + dx} fy={100 + dy} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={colore} stopOpacity="0" />
          <Stop offset="0.5" stopColor={colore} stopOpacity="0.02" />
          <Stop offset="0.72" stopColor={colore} stopOpacity="0.5" />
          <Stop offset="0.8" stopColor={colore} stopOpacity="1" />
          <Stop offset="0.86" stopColor={colore} stopOpacity="0.32" />
          <Stop offset="1" stopColor={colore} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx="100" cy="100" r="99" fill={`url(#${id})`} />
    </Svg>
  );
}

export function Sfera({ dimensione, fase = 'riposo', livello = 0 }: { dimensione: number; fase?: FaseSfera; livello?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const giro = useRef(new Animated.Value(0)).current;
  const respiro = useRef(new Animated.Value(0)).current;
  const volume = useRef(new Animated.Value(0)).current;
  const [fermo, setFermo] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setFermo).catch(() => {});
    const a = AccessibilityInfo.addEventListener('reduceMotionChanged', setFermo);
    return () => a.remove();
  }, []);

  useEffect(() => {
    if (fermo) return;
    giro.setValue(0);
    const a = Animated.loop(Animated.timing(giro, { toValue: 1, duration: GIRO[fase], easing: Easing.linear, useNativeDriver: nativo }));
    const mezzo = fase === 'parla' ? 420 : 1_900;
    const onda = (toValue: number) => Animated.timing(respiro, { toValue, duration: mezzo, easing: Easing.inOut(Easing.sin), useNativeDriver: nativo });
    const b = Animated.loop(Animated.sequence([onda(1), onda(0)]));
    a.start(); b.start();
    return () => { a.stop(); b.stop(); };
  }, [fase, fermo, giro, respiro]);

  useEffect(() => {
    Animated.timing(volume, { toValue: livello, duration: 110, useNativeDriver: nativo }).start();
  }, [livello, volume]);

  const scala = Animated.add(
    respiro.interpolate({ inputRange: [0, 1], outputRange: [1 - RESPIRO[fase], 1 + RESPIRO[fase]] }),
    volume.interpolate({ inputRange: [0, 1], outputRange: [0, 0.16] }),
  );
  const ruota = (da: string, a: string) => ({ transform: [{ rotate: giro.interpolate({ inputRange: [0, 1], outputRange: [da, a] }) }] });

  return (
    <View style={{ width: dimensione, height: dimensione }} aria-hidden pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: scala }] }]}>
        <Animated.View style={[StyleSheet.absoluteFill, ruota('0deg', '360deg')]}>
          <Alone colore={colori.fucsia} id={`${id}f`} dx={-9} dy={6} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, ruota('360deg', '0deg')]}>
          <Alone colore={colori.azzurro} id={`${id}a`} dx={11} dy={-9} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}
