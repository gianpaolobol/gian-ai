import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState, View } from 'react-native';
import { chiama } from '@/lib/api';
import { colori } from '@/lib/tema';
import type { Uso } from '@/server/uso';
import { Avviso, Bottone, Testo } from './Base';

const NOMI = { ricerche: 'Ricerche sul web', voce: 'Trascrizioni della voce', immagini: 'Immagini' } as const;

/** Per il proprietario: la somma vera delle quote gratuite di oggi, letta dai contatori che decidono se una richiesta può partire. */
export function UsoOggi() {
  const [uso, setUso] = useState<Uso | null>(null), [errore, setErrore] = useState(false);
  // [Codex] Una sola lettura per volta, soltanto col pannello in primo piano.
  const [numero, riprova] = useState(0);
  useFocusEffect(useCallback(() => {
    let corrente: AbortController | undefined;
    const aggiorna = async () => {
      if (corrente || (AppState.currentState && AppState.currentState !== 'active')) return;
      const richiesta = corrente = new AbortController();
      try {
        const dati = await (await chiama('uso', { method: 'GET', signal: richiesta.signal })).json();
        if (!richiesta.signal.aborted) { setUso(dati); setErrore(false); }
      } catch {
        if (!richiesta.signal.aborted) { setUso(null); setErrore(true); }
      } finally { if (corrente === richiesta) corrente = undefined; }
    };
    void aggiorna();
    const timer = setInterval(aggiorna, 60_000);
    const eventi = AppState.addEventListener('change', stato => {
      if (stato === 'active') void aggiorna();
      else { corrente?.abort(); corrente = undefined; }
    });
    return () => { clearInterval(timer); eventi.remove(); corrente?.abort(); };
  }, [numero]));
  if (errore) return <><Avviso>Non riesco a leggere l’uso di oggi.</Avviso><Bottone testo="Riprova" variante="linea" onPress={() => riprova(n => n + 1)} /></>;
  if (!uso) return null;
  const { usate, totale } = uso.ai, parte = totale ? Math.min(100, (usate / totale) * 100) : 100;
  return (
    <>
      {uso.aggiornato && <Testo tipo="nota">Lettura delle {new Date(uso.aggiornato).toLocaleTimeString('it-IT')} · aggiornamento ogni minuto</Testo>}
      {uso.avvisi.map(x => <Avviso key={x}>{x}</Avviso>)}
      <Testo tipo="nota">Limiti interni configurati per testo pubblico. Il saldo effettivo del fornitore può essere diverso.</Testo>
      <Testo>{usate} richieste alle AI su {totale}</Testo>
      <View role="progressbar" aria-label="Richieste ai modelli" aria-valuenow={Math.round(parte)} style={{ height: 6, borderRadius: 3, backgroundColor: colori.bordo }}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colori.fucsia, width: `${parte}%` }} />
      </View>
      {uso.modelli.map(m => <Testo key={m.id} tipo="nota">{m.nome} · {m.usate} su {m.totale}{m.pausa ? ' · in pausa' : ''}</Testo>)}
      {uso.web?.map(m => <Testo key={m.nome} tipo="nota">{m.nome} · {m.usate} su {m.totale}{m.pausa ? ' · in pausa' : ''}</Testo>)}
      {uso.tavily === null && <Avviso>Saldo Tavily non verificabile.</Avviso>}
      {uso.tavily && <Testo>Tavily · {uso.tavily.usati} crediti usati su {uso.tavily.totale} nel piano · {uso.tavily.residui} di margine teorico piano/chiave. Limiti dello spazio di lavoro non verificati. Extra a consumo · uso {uso.tavily.paygoUso ?? 'non verificato'} · limite {uso.tavily.paygoLimite ?? 'non verificato'}</Testo>}
      {uso.tavily && uso.tavily.residui <= uso.tavily.totale * 0.2 && <Avviso>Crediti Tavily al 20% o meno.</Avviso>}
      {uso.attivo && <>
        <Testo>Chat e ricerca · oggi UTC</Testo>
        <Testo tipo="nota">Campione parziale degli invii con spazio per registrare le misure. I totali includono i tentativi falliti. Token e crediti sono quelli dichiarati nelle risposte disponibili.</Testo>
        {!uso.misure ? <Avviso>Misure non disponibili.</Avviso> : !uso.misure.length ? <Testo tipo="nota">Nessun invio registrato.</Testo> :
          uso.misure.map(m => <View key={m.modello}>
            <Testo>{m.modello} · {m.invii} invii · {m.errori} errori · {Math.round(m.durata / m.invii)} ms in media</Testo>
            <Testo tipo="nota">{m.modello === 'web-tavily' ? m.crediti + ' crediti segnalati' : m.ingresso + ' token in ingresso · ' + m.uscita + ' in uscita'}</Testo>
            {!!m.errori && <Avviso>{m.limiti} limiti HTTP 429 · {m.indisponibili} indisponibilità 503 · {m.errori - m.limiti - m.indisponibili} altri errori</Avviso>}
            {!!m.otp && <Testo tipo="nota">Limite di uscita al minuto superato {m.otp} volte.</Testo>}
            {!!m.tpd && <Testo tipo="nota">Limite giornaliero di token superato {m.tpd} volte.</Testo>}
            {(m.richieste != null || m.minuto != null) && <Testo tipo="nota">Residuo storico Groq osservato alle {new Date(m.visto).toLocaleTimeString('it-IT')} · richieste giornaliere {m.richieste ?? 'n.d.'} · token al minuto {m.minuto ?? 'n.d.'}</Testo>}
          </View>)}
      </>}
      {(Object.keys(NOMI) as (keyof typeof NOMI)[]).filter((k) => uso[k].totale > 0).map((k) => (
        <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}><Testo tipo="nota">{NOMI[k]}</Testo><Testo tipo="nota">{uso[k].usate} su {uso[k].totale}</Testo></View>
      ))}
      <Testo tipo="nota">{`Sono i contatori condivisi dei modelli disponibili. Ogni risposta può richiedere più invii. Restano validi il piano personale e i limiti al minuto. Le ricerche personali ripartono a mezzanotte, i modelli alle ${uso.ricarica}.${uso.fermi.length ? ` In pausa lunga, senza capacità residua per il calcolo, ${uso.fermi.join(', ')}.` : ''}`}</Testo>
    </>
  );
}
