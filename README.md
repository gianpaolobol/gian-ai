# Gian AI

<!-- inizio-riquadro-linee-guida -->
> **Linee guida v1.1.0** — Questo progetto segue le linee guida comuni dei progetti di Gian Paolo Franceschini: leggi prima [`LINEE_GUIDA.md`](LINEE_GUIDA.md), poi [`AGENTS.md`](AGENTS.md) e [`STATO.md`](STATO.md).
<!-- fine-riquadro-linee-guida -->

Assistente per iOS, Android e web, scritto e a voce, che usa solo modelli AI gratuiti.

| Parte | Dove |
|---|---|
| Schermate | `src/app/`, `src/components/` |
| Orchestratore ed elenco dei modelli | `src/server/` |
| API | `src/app/api/` |
| Database, permessi e contatori | `server/supabase/migrations/` |
| Voce personale (OpenVoice V2) | `server/voce/` |

## Avvio

Serve Node 22. Copia `.env.example` in `.env.local`, compila i valori, poi:

```
npm ci
npm run web
```

## Prove

```
npm run typecheck
npm test            # orchestratore
npm run test:sql    # schema su PostgreSQL temporaneo
npm run test:e2e    # percorso completo in Chrome, con servizi simulati
```

Per la voce: `OPENVOICE=<cartella OpenVoice> python -m pytest tests/test_voce.py`.

Per mettere in funzione l'app: [`docs/ATTIVAZIONE.md`](docs/ATTIVAZIONE.md). Perché è fatta così: [`docs/decisioni/0001-base.md`](docs/decisioni/0001-base.md).
