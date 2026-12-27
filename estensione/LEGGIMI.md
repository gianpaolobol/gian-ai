# Gian AI per Chrome

Il pannello laterale mostra Gian AI. Quando scrivi una domanda legge la pagina aperta, propone i valori e, con il tuo tasto, li scrive nei campi.

**Non salva, non invia, non preme i tasti del sito.** Password, codici, carte, IBAN e consensi non si leggono e non si compilano.

## Come si installa (computer)

Funziona solo con una versione pubblicata di Gian AI che comprende il ponte (`src/lib/estensione.web.ts`).

1. `npm run estensione` crea `dist/Gian AI estensione.zip`. Estrai la cartella in un posto stabile.
2. In Chrome apri `chrome://extensions` e accendi «Modalità sviluppatore».
3. «Carica estensione non pacchettizzata» e scegli la cartella.
4. Dal pezzo di puzzle in alto a destra, fissa l'icona di Gian AI.

## Come si usa

1. Nella pagina da compilare clicca l'icona di Gian AI. Il clic è anche il permesso di vedere quella pagina.
2. Scrivi cosa vuoi cambiare. Leggi la proposta e tocca «Compila la pagina».
3. Controlla i campi e premi tu il tasto del sito. «Annulla le modifiche» rimette tutto com'era.

«Consenti sempre qui» evita il clic su quel sito. Si toglie da `chrome://extensions`, Dettagli.
