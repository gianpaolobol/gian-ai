import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import type { Modifica } from '@/lib/modifiche';
import { colori } from '@/lib/tema';
import { Avviso, Bottone, Campo, Testo } from './Base';

const righe = (t: string, segno: string) => (t ? t.split('\n').map((r) => `${segno} ${r}`).join('\n') : '');

/** Mostra per intero ciò che cambierebbe. Senza `onApprova` è solo da leggere. */
export function Proposta({ modifiche, repo, onApprova, onControlla }: { modifiche: Modifica[]; repo?: string; onApprova?: (titolo: string) => Promise<void>; /** Controlla in anticipo, senza scrivere. */ onControlla?: () => void }) {
  const [titolo, setTitolo] = useState(`Modifica a ${[...new Set(modifiche.map((m) => m.file.split('/').at(-1)))].join(' e ')}`);
  const [attesa, setAttesa] = useState(false);
  const [errore, setErrore] = useState('');
  // Una volta sola, quando si può approvare: intanto la persona legge. Un errore si vedrà premendo il tasto.
  const pronta = Boolean(onControlla), controlla = useRef(onControlla); controlla.current = onControlla;
  useEffect(() => { if (pronta) controlla.current?.(); }, [pronta]);
  const approva = async () => {
    if (!onApprova || attesa) return;
    setAttesa(true); setErrore('');
    try { await onApprova(titolo.trim()); }
    catch (e) { setErrore(e instanceof Error ? e.message : 'Modifica non inviata. Riprova.'); }
    setAttesa(false);
  };
  return (
    <View style={s.scheda}>
      <Testo tipo="medio">{repo ? `Modifica proposta a ${repo}` : 'Modifica proposta'}</Testo>
      {modifiche.map((m, i) => (
        <View key={i} style={{ gap: 6 }}>
          <Testo tipo="nota" selectable>{m.file}{m.cerca ? '' : ' (nuovo file)'}</Testo>
          <ScrollView horizontal style={s.codice} contentContainerStyle={{ padding: 12 }}>
            <View>
              {m.cerca ? <Testo selectable style={[s.riga, { color: colori.errore }]}>{righe(m.cerca, '−')}</Testo> : null}
              {m.sostituisci ? <Testo selectable style={[s.riga, { color: colori.azzurro }]}>{righe(m.sostituisci, '+')}</Testo> : null}
            </View>
          </ScrollView>
        </View>
      ))}
      {onApprova ? (
        <>
          <Campo etichetta="Titolo della pull request" value={titolo} onChangeText={setTitolo} maxLength={100} />
          {errore ? <Avviso>{errore}</Avviso> : null}
          <Bottone testo="Approva e apri la pull request" onPress={approva} attesa={attesa} disabilitato={!titolo.trim()} />
          <Testo tipo="nota">Va su un ramo separato. Il ramo principale non cambia finché non la unisci tu.</Testo>
        </>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  scheda: { gap: 14, borderWidth: 1, borderColor: colori.bordo, borderRadius: 18, padding: 16, backgroundColor: colori.superficie },
  codice: { borderRadius: 10, backgroundColor: colori.nero, flexGrow: 0 },
  riga: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' }), fontSize: 13, lineHeight: 19 },
});
