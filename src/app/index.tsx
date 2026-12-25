import { Redirect } from 'expo-router';
import { useStato } from '@/lib/stato';

export default function Inizio() {
  const { sessione, preferenze } = useStato();
  return <Redirect href={sessione ? (preferenze.cambiaPassword ? '/password' : '/chat') : preferenze.benvenuto ? '/accesso' : '/benvenuto'} />;
}
