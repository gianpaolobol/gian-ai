import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Avviso, Bottone, Testo } from './Base';
import { passi, consegnaLocale } from '@/lib/compiti';

export function Compiti({ bozza }: { bozza: string }) {
  const [aperto, apri] = useState(false), [scelte, scegli] = useState<number[]>([]);
  const [avviso, avvisa] = useState('');
  if (!aperto) return <Bottone variante="linea" testo="Prepara attività sul computer" onPress={() => apri(true)} />;
  const righe = passi(bozza);
  let testo = '';
  try { testo = consegnaLocale(righe.filter((_, i) => scelte.includes(i))); } catch { /* scelta incompleta */ }
  return <View style={{ gap: 10 }}>
    <Testo tipo="medio">Attività dalla bozza</Testo>
    <Testo tipo="nota">Seleziona fino a 12 righe. Copia il piano e incollalo nell’assistente del computer. Qui non si avvia alcuna azione. Gli appunti potrebbero sincronizzarsi fra dispositivi.</Testo>
    {righe.map((r, i) => <Pressable key={i} role="checkbox" aria-checked={scelte.includes(i)} onPress={() => {
      scegli(v => v.includes(i) ? v.filter(x => x !== i) : [...v, i]); avvisa('');
    }}><Testo>{scelte.includes(i) ? '☑ ' : '☐ '}{r}</Testo></Pressable>)}
    {testo ? <Testo selectable>{testo}</Testo> : <Testo tipo="nota">Scegli da 1 a 12 azioni, massimo 500 caratteri per riga.</Testo>}
    <Bottone testo="Conferma e copia il piano" disabilitato={!testo} onPress={async () => {
      if (!testo) return;
      try { await navigator.clipboard.writeText(testo); avvisa('Piano copiato.'); }
      catch { avvisa('Appunti non disponibili. Seleziona il piano e copialo manualmente.'); }
    }} />
    {avviso ? <Avviso>{avviso}</Avviso> : null}
    <Bottone testo="Chiudi piano" variante="testo" onPress={() => { apri(false); scegli([]); avvisa(''); }} />
  </View>;
}
