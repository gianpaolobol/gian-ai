# [Codex] Controllo dei fornitori

Il proprietario trova il pannello in Impostazioni → Capacità dei fornitori. Il pannello aggiorna i contatori ogni minuto in primo piano e segnala l’80% dei tetti interni per modello e ricerca. Le pause e i limiti esistenti continuano a decidere gli invii.

## Attivazione dopo la revisione

1. Applicare in un ambiente di prova la migrazione 0018 dopo le precedenti, poi abilitare sul server `MONITOR_0018=applicata`. Senza questa variabile rimangono i contatori di prenotazione. Per disattivare, togliere la variabile prima del ritorno 0018, che elimina le statistiche.
2. Facoltativamente impostare `LEGGI_USO_TAVILY=attivo`. Il proprietario con ricerca abilitata e piano verificato ottiene un GET su /usage di Tavily a ogni aggiornamento se il motore non è in pausa. Nessuna ricerca di prova. Il saldo è teorico, la cache dura un minuto per processo e il pannello distingue il consumo extra e il limite extra anche quando sconosciuti. I limiti dello spazio di lavoro non sono verificati. Il calcolo usa il minore tra piano Researcher e limite della chiave. Dati mancanti, piano inatteso o timeout rendono il saldo non verificabile.
3. Controllare con dati simulati il ripiego su 429, l’avviso 503, il mancato accesso degli invitati e gli aggiornamenti ripetuti. Il rilascio richiede una decisione separata.

## Interpretazione

Le chat dell’app e della rotta compatibile, le riletture e le ricerche nell’orchestratore alimentano le statistiche anche a pannello chiuso. I contatori delle prenotazioni includono anche altri percorsi. Immagini, voce, chiamate esterne a Gian AI e prove GitHub non confluiscono nelle statistiche HTTP. Un successo HTTP può ancora produrre una risposta scartata. Gli errori di trasporto rientrano negli altri errori.

Dopo la chiusura ordinaria e solo se resta una richiesta disponibile, una transazione separata salva aggregati per modello e giorno UTC di registrazione. Alla successiva scrittura elimina i giorni precedenti agli ultimi 30. Le misure sono facoltative e possono mancare in caso di guasto. Il pannello mostra la giornata UTC corrente. I valori sommano soltanto i token e crediti comunicati. Uno zero può indicare dati mancanti. Nessuna domanda, risposta, chiave o identità nelle misure.

Groq comunica talvolta le richieste giornaliere e i token al minuto nelle intestazioni. Il pannello mostra l’ultima lettura registrata. Groq 120B e web condividono il saldo, quindi i residui non si sommano. Le chiamate di Gemini, OpenRouter e Cloudflare mostrano il consumo osservato e i tetti locali. Non si può dedurre il saldo dell’account o i neuroni disponibili da questi dati. Il monitor non autorizza il confronto reale sulle 29 domande.

[Codex] Revisione Dot R1. Se la chiusura richiede un secondo tentativo, manca spazio o il monitor non risponde, il campione si perde. Gli invii più costosi possono quindi essere sottorappresentati. La scrittura del monitor ha 800 ms di tempo e avviene solo dopo la conferma della chiusura. L’orario dei residui è quello della misura sul server, indipendente dall’ordine di arrivo nel database. Un campione più recente senza intestazioni rende il residuo ignoto.
