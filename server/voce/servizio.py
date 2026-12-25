"""Servizio HTTP della voce personale. Ascolta solo su questo computer; dall'esterno si arriva dal tunnel.

Avvio: python servizio.py   (richiede VOCE_TOKEN, almeno 32 caratteri)
"""
import hmac
import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, Field

from motore import Motore, ProfiloAssente


class Domanda(BaseModel):
    testo: str = Field(min_length=1, max_length=1200)


def crea_app(token, motore=None):
    if len(token or "") < 32:
        raise SystemExit("VOCE_TOKEN mancante o troppo corto (minimo 32 caratteri).")

    @asynccontextmanager
    async def ciclo(app):
        app.state.motore = motore or Motore()
        yield

    def autorizza(req: Request):
        dato = req.headers.get("authorization", "")
        if not hmac.compare_digest(dato.encode(), f"Bearer {token}".encode()):
            raise HTTPException(401, "non autorizzato")

    app = FastAPI(lifespan=ciclo, docs_url=None, redoc_url=None, openapi_url=None, dependencies=[Depends(autorizza)])

    @app.get("/salute")
    def salute(req: Request):
        m = req.app.state.motore
        return {"ok": True, "profilo": m.profilo.exists(), "dispositivo": m.dispositivo}

    @app.post("/sintesi")
    def sintesi(domanda: Domanda, req: Request):
        try:
            audio = req.app.state.motore.sintesi(domanda.testo)
        except ProfiloAssente:
            raise HTTPException(409, "profilo vocale assente")
        return Response(audio, media_type="audio/wav", headers={"x-voce-sintetica": "si", "cache-control": "no-store"})

    @app.delete("/profilo")
    def elimina(req: Request):
        return {"eliminato": req.app.state.motore.elimina_profilo()}

    return app


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(crea_app(os.environ.get("VOCE_TOKEN")), host="127.0.0.1", port=8765, access_log=False)
