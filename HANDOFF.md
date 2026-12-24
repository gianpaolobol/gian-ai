# Gian AI — handoff Claude — 2026-12-24

## Mandato
Sviluppare app Expo Router iOS/Android/web, brand esatto Gian AI, nero assoluto #000, fucsia #FF24BC, azzurro #82EAFF. Budget aggiuntivo zero. Non acquistare crediti, non attivare billing, non pubblicare sugli store senza approvazione. Repository attualmente pubblico: chiedere al proprietario di renderlo privato prima di materiale riservato.

## Stato verificato
Repo gianpaolobol/gian-ai; documenti docs/ARCHITECTURE.md (e699c2a), docs/VOICE.md (b32bdf9). Nessuna implementazione applicativa o test reale confermato. Progetto Expo gian-ai creato secondo utente; GROQ_API_KEY, GEMINI_API_KEY, OPENROUTER_API_KEY, MISTRAL_API_KEY inserite secondo utente, non collaudate. Non leggere o esporre valori. Progetto Floot iniziale abbandonato a favore di Expo.

## UX
Schermate: onboarding/login email e verifica, chat con cronologia e selezione automatica modelli, modalità vocale con sfera neon animata, impostazioni, abbonamenti. Free 2 ore/giorno, Pro 5 ore/giorno, Plus 5x Pro (25 ore equivalenti di capacità, non 25 ore cronologiche; definizione metrica da approvare). Prezzi non definiti; Pro/Plus non acquistabili per ora. Non promettere disponibilità superiore alle quote API.

## Implementazione prioritaria
1. Verificare repo, creare branch, scaffold Expo Router e collegare esatto project ID Expo. 2. UI responsive e schermate. 3. Supabase Auth email e verifica, RLS e rate limits atomici; usare solo piano gratuito. 4. API server EAS Hosting, mai EXPO_PUBLIC per chiavi provider; allowlist modelli free verificata per ciascun account, timeout, fallback su quota, nessun modello a pagamento, blocco globale e per utente, niente log di prompt/segreti. OpenRouter solo :free o openrouter/free. Verificare che gli account non abbiano billing attivo. 5. Voce: Groq Whisper se quota gratuita disponibile; OpenVoice V2 upstream https://github.com/myshell-ai/OpenVoice, TTS italiano compatibile da valutare (italiano non nativo V2). Esecuzione locale Gigabyte, nessun compute a pagamento. 6. Test reali, build APK/TestFlight e web entro quote Expo, senza pubblicazione store. Aggiornare STATO.md e coordinare via Linear.

## Campione vocale
Utente ha autorizzato clonazione della propria voce e allegato Nuova registrazione 3.m4a nella chat ChatGPT; è stato anche prodotto gian_voice_reference.wav. Claude deve ricevere il file privatamente dall'utente, non tramite Git pubblico. Nessun embedding o clone effettivamente generato. Proteggere campione e profilo, autenticare endpoint, etichettare voce sintetica, prevedere revoca e cancellazione.

## Accettazione
Test chat reale per ogni provider configurato, fallback 429, blocco costi, auth e isolamento utenti, audio italiano e somiglianza valutata dal proprietario, build verificata. Distinguere sempre codice, test e deploy. Nessuna spesa.
