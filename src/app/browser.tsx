import { Testo, Avviso, Bottone } from '@/components/Base';
import { useCopia } from '@/components/Compila';
import { Pagina, Sezione } from '@/components/Pagina';
import { SEGNALIBRO } from '@/pagina/segnalibro';

const PARTI: [string, string[]][] = [
  ['Come si mette in Safari', ['Apri un sito qualunque in Safari, tocca Condividi e poi «Aggiungi segnalibro». Chiamalo Gian AI e salva.', 'Apri i Segnalibri, tocca Modifica e poi Gian AI. Cancella l’indirizzo, incolla ciò che hai copiato e salva.']],
  ['Come si mette in Chrome', ['Apri un sito qualunque in Chrome, tocca i tre puntini e poi «Aggiungi ai preferiti».', 'Modifica quel preferito: come nome scrivi Gian AI, come indirizzo incolla ciò che hai copiato.', 'Per usarlo su iPhone, nella pagina da compilare tocca la barra dell’indirizzo, scrivi Gian AI e scegli il preferito.']],
  ['Come si usa', ['Nella pagina apri il segnalibro e tocca «Copia la pagina per Gian AI».', 'Torna in Gian AI, incolla nella chat e scrivi cosa vuoi cambiare.', 'Controlla la proposta, tocca «Copia per compilare», torna nella pagina, apri di nuovo il segnalibro e tocca «Incolla e compila».', 'Controlla i campi e premi tu Salva o Invia. Se qualcosa non va, tocca «Annulla le modifiche».']],
  ['Cosa non fa', ['Non salva e non invia. Alcuni siti però salvano da soli mentre si scrive: lì una modifica può restare subito, quindi prova prima con un campo solo.', 'Non legge e non compila password, codici, carte, IBAN e consensi: quelli restano a te.', 'Alcuni siti bloccano i segnalibri o usano riquadri che non si possono leggere. In quel caso usa i tasti Copia di ogni campo.']],
];
export default function Browser() {
  const { copiato, errore, copia } = useCopia();
  return (
    <Pagina titolo="Compilare i siti" indietro="/impostazioni">
      <Testo>Un segnalibro permette a Gian AI di leggere la pagina che hai aperto e di compilarla, nel browser in cui sei già collegato. Si mette una volta sola.</Testo>
      {errore ? <Avviso>{errore}</Avviso> : null}
      <Bottone testo={copiato ? 'Copiato' : 'Copia il segnalibro'} onPress={() => copia('segnalibro', SEGNALIBRO)} />
      {PARTI.map(([titolo, frasi]) => <Sezione key={titolo} titolo={titolo}>{frasi.map((f, i) => <Testo key={f}>{titolo === 'Cosa non fa' ? f : `${i + 1}. ${f}`}</Testo>)}</Sezione>)}
    </Pagina>
  );
}
