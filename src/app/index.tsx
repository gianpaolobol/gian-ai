import { Redirect, usePathname, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useStato } from '@/lib/stato';

export default function Inizio() {
  const { sessione, preferenze } = useStato();
  const destinazione = sessione ? (preferenze.cambiaPassword ? '/password' : '/chat') : preferenze.benvenuto ? '/accesso' : '/benvenuto';
  const percorso = usePathname();
  const router = useRouter();
  // [Codex] Nel web il cambio di account ricostruisce le rotte protette.
  // Aspetta il frame successivo. Annulla la destinazione se cambia di nuovo
  // la sessione o se la navigazione ha già lasciato la radice.
  useEffect(() => {
    if (Platform.OS !== 'web' || percorso !== '/') return;
    const frame = requestAnimationFrame(() => router.replace(destinazione));
    return () => cancelAnimationFrame(frame);
  }, [destinazione, percorso, router]);
  return Platform.OS === 'web' ? null : <Redirect href={destinazione} />;
}
