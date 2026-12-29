import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Testo } from '@/components/Base';
import { Pagina } from '@/components/Pagina';
import { identita } from '@/lib/identita';
import { supabase } from '@/lib/supabase';
import { colori } from '@/lib/tema';

const PIANI = [
  { id: 'free', nome: 'Free', capacita: '2 ore al giorno', nota: 'Chat e voce con i modelli gratuiti.' },
  { id: 'pro', nome: 'Pro', capacita: '5 ore al giorno', nota: 'Più spazio per chi lo usa ogni giorno.' },
  { id: 'plus', nome: 'Plus', capacita: '5 volte Pro', nota: 'La capacità più ampia, per lavori lunghi.' },
];

export default function Abbonamenti() {
  const [mio, setMio] = useState<string | null>(null);
  useEffect(() => { supabase(identita()).from('profili').select('piano').single().then(({ data }) => setMio(data?.piano ?? null)); }, []);
  return (
    <Pagina titolo="Piani" indietro="/impostazioni">
      <View>
        {PIANI.map((p) => {
          const attivo = p.id === mio;
          return (
            <View key={p.id} style={s.piano}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Testo tipo="titolo" style={[{ fontSize: 24 }, attivo && { color: colori.fucsia }]}>{p.nome}</Testo>
                <Testo tipo="nota" style={attivo && { color: colori.fucsia }}>{attivo ? 'Il tuo piano' : p.id === 'free' ? '' : 'Non ancora disponibile'}</Testo>
              </View>
              <Testo tipo="medio">{p.capacita}</Testo>
              <Testo tipo="nota">{p.nota}</Testo>
            </View>
          );
        })}
      </View>
      <Testo tipo="nota">Le ore sono un tetto massimo, non una garanzia: i modelli gratuiti hanno quote condivise fra tutti e possono esaurirsi prima. Un messaggio scritto vale 30 secondi, la voce vale la sua durata.</Testo>
    </Pagina>
  );
}

const s = StyleSheet.create({ piano: { gap: 6, paddingVertical: 20, borderTopWidth: 1, borderColor: colori.bordo } });
