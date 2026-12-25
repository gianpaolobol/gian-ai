import { Redirect } from 'expo-router';
import { useStato } from '@/lib/stato';

export default function Inizio() {
  const { sessione, preferenze } = useStato();
  return <Redirect href={sessione ? '/chat' : preferenze.benvenuto ? '/accesso' : '/benvenuto'} />;
}
