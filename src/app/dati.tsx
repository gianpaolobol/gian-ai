import { Testo } from '@/components/Base';
import { Pagina, Sezione } from '@/components/Pagina';

const PARTI: [string, string[]][] = [
  ['Chi se ne occupa', ['Gian AI è un progetto personale di Gian Paolo Franceschini, in prova gratuita e su invito. Per qualunque richiesta scrivi a chi ti ha invitato.']],
  ['Cosa salviamo', ['Email, password in forma cifrata, chat, ricordi che scegli di salvare e quanto usi l’app. Stanno su Supabase, in un centro dati a Francoforte.', 'Nell’app nessun altro utente vede le tue chat e i tuoi ricordi. Chi gestisce il progetto ha accesso tecnico al database: non scrivere cose che non vorresti affidargli.']],
  ['Cosa ricevono le AI', ['Per risponderti mandiamo la domanda, i messaggi recenti della chat e i ricordi utili a Groq, Cloudflare o OpenRouter, che possono trovarsi fuori dall’Unione Europea. Chiediamo a OpenRouter di usare solo fornitori che non conservano i messaggi per addestrare.', 'Per migliorare la scelta dell’AI, una parte delle domande scritte e delle loro risposte viene riletta da un’altra AI presso Groq, che dà un voto. Conserviamo solo argomento, nome dell’AI e punteggio, senza testi e senza il tuo nome.', 'Se chiedi un’immagine, la sua descrizione va a Cloudflare, che la disegna. L’immagine resta solo sul tuo dispositivo. Documenti, fogli, disegni e modelli 3D si costruiscono sul tuo dispositivo dal testo della chat.', 'I file che alleghi restano sul tuo dispositivo. Per i disegni e i modelli 3D mandiamo a Groq, Cloudflare o OpenRouter solo una descrizione: nome del file, layer, misure, coordinate e testi che contiene. Per le immagini mandiamo a Groq o Cloudflare una copia ridotta, senza la posizione e gli altri dati nascosti della foto. La descrizione resta salvata nella chat. Nelle chat con un file allegato non cerchiamo sul web.', 'Quando serve un’informazione recente cerchiamo sul web. Al motore di ricerca arrivano le parole da cercare, non il tuo nome né la tua email. Usiamo Groq, che si appoggia a Exa, e di riserva Tavily, che riceve la tua ultima domanda o un suo riassunto e può usarla per migliorare i propri servizi e addestrare modelli.', 'Le domande sui social e i link che incolli vanno a Tavily, che legge solo contenuti pubblici. Non incollare link personali o riservati.', 'Quando chiedi libri, podcast, archivi, opere, modelli 3D o siti del passato, le parole da cercare vanno alla banca dati adatta, per esempio Internet Archive, Apple Podcasts, Europe PMC o Sketchfab. Non ricevono il tuo nome né la tua email. Le ricerche di video possono usare i servizi API di YouTube: valgono i Termini di servizio di YouTube (youtube.com/t/terms) e le norme sulla privacy di Google (policies.google.com/privacy).', 'Le domande a voce vanno a Groq per essere trascritte. Se la memoria è accesa mandiamo anche i nomi propri presenti nei tuoi ricordi, così vengono scritti giusti. Noi non conserviamo la registrazione.']],
  ['Cosa puoi fare', ['Nell’app puoi cancellare ogni chat e ogni ricordo, oppure eliminare l’account con tutto il suo contenuto: Impostazioni, Elimina account.']],
  ['Cosa è meglio non scrivere', ['Password, dati sanitari, documenti e informazioni private di altre persone, soprattutto nelle domande che richiedono una ricerca. Le AI possono sbagliare: non usarle per decisioni mediche, legali o di sicurezza.']],
];

export default function Dati() {
  return (
    <Pagina titolo="Come usiamo i tuoi dati" indietro="/">
      {PARTI.map(([titolo, frasi]) => <Sezione key={titolo} titolo={titolo}>{frasi.map((f) => <Testo key={f}>{f}</Testo>)}</Sezione>)}
      <Testo tipo="nota">Versione di prova del 26 dicembre 2026.</Testo>
    </Pagina>
  );
}
