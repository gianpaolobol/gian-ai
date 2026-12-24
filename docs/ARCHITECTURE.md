# Gian AI — architettura iniziale

Expo Router (iOS, Android, web), API server EAS Hosting, Supabase Auth. Nessuna chiave nel client. Nessun acquisto, billing o deploy a pagamento autorizzato.

## Router
Groq primario; Gemini, OpenRouter e Mistral opzionali. Abilitare solo provider con account free verificato e modelli in allowlist gratuita. OpenRouter esclusivamente openrouter/free o varianti :free. Non usare fallback a pagamento. Su 429 rispettare Retry-After, passare a un provider disponibile; su esaurimento totale restituire indisponibilità. Quote condivise, non promettere ore per utente. Autenticazione server, limiti per utente e globali atomici, timeout, limiti token e nessun log di prompt o segreti. Verificare termini e privacy prima della distribuzione pubblica.

## Variabili server
GROQ_API_KEY, GEMINI_API_KEY, OPENROUTER_API_KEY, MISTRAL_API_KEY. Nessun valore reale nel repository. Provider senza chiave disabilitato.

## Stato
Solo progetto architetturale iniziale. Implementazione, test, autenticazione e deploy ancora da eseguire.
