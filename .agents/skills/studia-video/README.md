# [Codex] Studia video per Gian AI

Questa cartella contiene una skill per agenti compatibili con SKILL.md e uno strumento autonomo da terminale. Si può copiare la cartella studia-video in ~/.agents/skills/ oppure usare direttamente lo script. Eseguire i comandi da questa cartella. Per un repository locale Codex deve essere autorizzato a caricarne le skill.

## Preparazione su macOS o Linux

Python 3.11 o successivo. L'installazione richiede la rete. Le prove con dati fittizi funzionano offline.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python scripts/test_studia.py
```

## Esempi

Scegli un percorso di uscita nuovo. Il programma non sovrascrive i file.

```sh
.venv/bin/python scripts/studia.py 'https://youtu.be/NYBiLNkQYJI' ~/video.vtt --lingua it
.venv/bin/python scripts/studia.py ~/lezione.srt ~/lezione.vtt
.venv/bin/python scripts/studia.py ~/intervista.mp4 ~/intervista.vtt --modello ~/modelli/ggml-base.bin --lingua it
```

Per i link si richiedono unicamente sottotitoli pubblici, anche automatici, in lingua esatta e formato VTT o SRT. Il sito riceve la richiesta. Il risultato dipende da lingua, piattaforma, rete e supporto di yt-dlp. Sono riconosciuti watch, Shorts e youtu.be, Instagram reel/p/tv, TikTok @nome/video, Facebook reel o pagina/videos e X o Twitter status. Servono URL completi, salvo youtu.be. Riconoscere il link non garantisce l'accesso. Nessun recupero di playlist, cookie o sessioni private. Rispettare i termini del servizio e i diritti di utilizzo.

Per audio/video locali occorrono FFmpeg e whisper-cli di [whisper.cpp](https://github.com/ggml-org/whisper.cpp) nel PATH, più un modello locale multilingue adatto. Il programma non scarica modelli. Usare solo file fidati con una traccia audio e durata massima di un'ora. L'audio temporaneo viene elaborato sul computer. Per video lunghi dividere prima il materiale e conservare l'offset di ciascuna parte.

## Gian AI web

Dalla chat scegli Allega un file e apri un .vtt o .srt UTF-8 fino a 2 MB. Leggi e modifica l'anteprima, poi chiedi per esempio «Quali affermazioni sono verificabili? Indica il minuto per ciascuna». Il file rimane sul dispositivo. Quando invii, nome ed estratto entrano nella chat e possono essere elaborati dai modelli autorizzati. Per una verifica indipendente occorre anche consultare fonti esterne. L'anteprima segnala se il contenuto è parziale e si ferma entro 8.000 caratteri. Per leggere tutto suddividi i sottotitoli in corrispondenza delle righe vuote mantenendo i tempi originali.

Il recupero da URL avviene sulla macchina della skill, separatamente dalla chat web. Il server Expo non esegue Python. Nessuna dipendenza da vidIQ, chiavi o abbonamenti. La skill analizza testo e parlato, senza riconoscimento delle immagini. Le analisi e le verifiche competono all'agente che usa la skill.

## Provenienza

Implementazione originale. Il [connettore di vidIQ](https://github.com/vid-io/vidiq-mcp) documenta un servizio remoto. Le skill MIT [TubeAgentKit](https://github.com/tubeagentkit/youtube-transcript-skills) e [TranscriptOut](https://github.com/artemchuikin/youtube-skills) richiedono servizi esterni. Nessun loro codice è incluso.

Dipendenze installate separatamente: [yt-dlp](https://github.com/yt-dlp/yt-dlp) (sorgenti Unlicense, verificare gli avvisi del pacchetto), whisper.cpp (MIT), [FFmpeg](https://ffmpeg.org/legal.html) (licenza secondo la build). Le versioni dei pacchetti Python sono fissate in requirements.txt.

## [Codex] Fedeltà della conversione

La CLI verifica i blocchi di origine e rifiuta una battuta non interpretabile prima di creare il file. Accetta millisecondi a tre cifre con virgola o punto. In chat un avviso segnala gli estratti parziali. Le versioni native di riferimento provate in locale sono FFmpeg 7.1.5 e whisper.cpp v1.9.6. I binari e i modelli non sono inclusi.
