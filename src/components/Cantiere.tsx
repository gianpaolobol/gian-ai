import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { NOME_REPO, nomePulito, type Lavoro } from '@/lib/cantiere';
import { colori } from '@/lib/tema';
import { Avviso, Bottone, Campo, Testo } from './Base';

/** Mostra cosa sta per succedere su GitHub. Senza `onApprova` è solo da leggere. */
export function Cantiere({ lavoro, onApprova }: { lavoro: Lavoro; onApprova?: (l: Lavoro, privata: boolean) => Promise<void> }) {
  const [nome, setNome] = useState(lavoro.nome);
  const [attesa, setAttesa] = useState('');
  const [errore, setErrore] = useState('');
  const crea = lavoro.tipo === 'crea', finale = nomePulito(nome), valido = NOME_REPO.test(finale);
  const approva = async (quale: string, privata: boolean) => {
    if (!onApprova || attesa) return;
    setAttesa(quale); setErrore('');
    try { await onApprova({ ...lavoro, nome: finale }, privata); }
    catch (e) { setErrore(e instanceof Error ? e.message : 'Non riuscito. Riprova.'); }
    setAttesa('');
  };
  const tasto = (testo: string, privata: boolean, variante?: 'linea') => <Bottone testo={testo} variante={variante} onPress={() => approva(testo, privata)} attesa={attesa === testo} disabilitato={!valido || Boolean(attesa)} />;
  return (
    <View style={s.scheda}>
      <Testo tipo="medio">{crea ? 'Nuova repo su GitHub' : 'Pubblica online'}</Testo>
      {onApprova ? <Campo etichetta="Nome della repo" value={nome} onChangeText={setNome} maxLength={60} autoCapitalize="none" autoCorrect={false} /> : <Testo tipo="nota">{nome}</Testo>}
      {onApprova && nome && finale !== nome ? <Testo tipo="nota">{valido ? `Si chiamerà ${finale}` : 'Servono almeno 3 lettere o numeri.'}</Testo> : null}
      {errore ? <Avviso>{errore}</Avviso> : null}
      {!onApprova ? null : crea ? (
        <>
          {tasto('Crea privata', true)}
          {tasto('Crea pubblica', false, 'linea')}
          <Testo tipo="nota">Pubblica significa che chiunque può leggerla. Serve se vuoi metterla online.</Testo>
        </>
      ) : (
        <>
          {tasto('Pubblica', false)}
          <Testo tipo="nota">{`La versione attuale del ramo principale sarà visibile a tutti su ${valido ? `${finale}-gp.expo.app` : 'expo.app'}.`}</Testo>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  scheda: { gap: 14, borderWidth: 1, borderColor: colori.bordo, borderRadius: 18, padding: 16, backgroundColor: colori.superficie },
});
