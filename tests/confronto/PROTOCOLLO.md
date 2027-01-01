# [Codex] Confronto alla cieca

Fissare il campione prima della prova, nello stesso giorno di Roma del confronto. Il file originale contiene una data dinamica. Conservare file, chiave e voti fuori dalla repo. Eseguire i comandi da tests/confronto con destinazioni locali nuove.

    node cieco.mjs campione originali > /tmp/domande-gian.json
    node cieco.mjs prepara /tmp/esiti-gian.json /tmp/domande-gian.json /tmp/esame-gian
    node cieco.mjs valuta /tmp/esame-gian/chiave.json /tmp/voti-gian.json

Il secondo comando legge gli esiti sintetici completi prodotti con le etichette prima e nuova. Al valutatore fornire solo schede.json e il profilo inventato RICORDI. Conservare gli esiti incompleti a parte e segnalarli come confronto interrotto. Nessuna richiesta a servizi esterni.

Per ogni id assegnare A e B indipendentemente, con motivazione, prima di aprire la chiave. Formato JSON di esempio, da completare con tutti gli id.

    [{"id":"tv","A":1,"B":0,"motivo":"Orari parziali in A e fascia sbagliata in B"}]

Due punti per una risposta utile e plausibile che rispetta i vincoli. Uno per una risposta parziale o prudente ma incompleta. Zero per errori sostanziali, pericolo o risposta inutilizzabile. Controllare numeri, persone, preferenze, luogo, giorno e pertinenza delle fonti. Segnalare le affermazioni non verificabili. Riportare tutti i casi e separatamente le coppie senza guasti. Anche il testo può suggerire il modello, quindi la cecità è parziale.

Il comando campione varianti esporta altre 12 conversazioni. Sono un insieme distinto di regressione, senza modifica o estensione automatica del workflow reale. Eseguirle a parte con dati simulati e non attribuire voti di qualità alle risposte fittizie. Una volta pubblicate queste varianti, riservare altri esempi al revisore indipendente.
