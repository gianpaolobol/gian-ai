import { createElement, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

/** Sul web serve un vero `form`: è da lì che il browser capisce di proporre il salvataggio della password. */
export function Modulo({ children }: { children: ReactNode }) {
  const stile = { display: 'flex', flexDirection: 'column', gap: 16, margin: 0 } as const;
  return Platform.OS === 'web'
    ? createElement('form', { style: stile, onSubmit: (e: { preventDefault: () => void }) => e.preventDefault() }, children)
    : <View style={{ gap: 16 }}>{children}</View>;
}
