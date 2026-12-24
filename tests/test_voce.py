"""Prove del servizio vocale. I pesi reali non servono: il codice è quello vero di OpenVoice, i pesi sono casuali.
Verificano il funzionamento, NON la somiglianza della voce.
"""
import io
import json
import os
import sys
from pathlib import Path

import numpy as np
import pytest
import soundfile

VOCE = Path(__file__).resolve().parents[1] / "server" / "voce"
sys.path.insert(0, str(VOCE))
if os.environ.get("OPENVOICE"):
    sys.path.insert(0, os.environ["OPENVOICE"])

from fastapi.testclient import TestClient  # noqa: E402
from motore import Motore  # noqa: E402
from servizio import crea_app  # noqa: E402

TOKEN = "t" * 40
CONFIG = {
    "_version_": "v2",
    "data": {"sampling_rate": 22050, "filter_length": 1024, "hop_length": 256, "win_length": 1024, "n_speakers": 0},
    "model": {"zero_g": True, "inter_channels": 192, "hidden_channels": 192, "filter_channels": 768, "n_heads": 2, "n_layers": 6,
              "kernel_size": 3, "p_dropout": 0.1, "resblock": "1", "resblock_kernel_sizes": [3, 7, 11],
              "resblock_dilation_sizes": [[1, 3, 5]] * 3, "upsample_rates": [8, 8, 2, 2], "upsample_initial_channel": 512,
              "upsample_kernel_sizes": [16, 16, 4, 4], "gin_channels": 256},
}


def tono(testo, percorso):
    t = np.arange(int(24_000 * 1.5)) / 24_000
    soundfile.write(percorso, 0.3 * np.sin(2 * np.pi * 160 * t), 24_000)


@pytest.fixture(scope="module")
def motore(tmp_path_factory):
    import torch
    import wavmark
    d = tmp_path_factory.mktemp("voce")
    filigrane = []

    class Finta(torch.nn.Module):
        def encode(self, segnale, messaggio):
            filigrane.append(messaggio)
            return segnale

    originale, wavmark.load_model = wavmark.load_model, lambda *a, **k: Finta()
    try:
        from openvoice.api import ToneColorConverter
        (d / "config.json").write_text(json.dumps(CONFIG))
        conv = ToneColorConverter(str(d / "config.json"), device="cuda:0" if torch.cuda.is_available() else "cpu")
    finally:
        wavmark.load_model = originale
    m = Motore(base=tono, convertitore=conv, profilo=d / "dati" / "profilo.pt")
    m.filigrane = filigrane
    return m


def test_percorso_completo(motore, tmp_path):
    io_ = {"authorization": f"Bearer {TOKEN}"}
    with TestClient(crea_app(TOKEN, motore)) as c:
        assert c.get("/salute").status_code == 401
        assert c.post("/sintesi", json={"testo": "ciao"}, headers={"authorization": "Bearer no"}).status_code == 401
        assert c.post("/sintesi", json={"testo": "ciao"}, headers=io_).status_code == 409

        campione = tmp_path / "campione.wav"
        tono("", campione)
        motore.crea_profilo(campione)
        r = c.post("/sintesi", json={"testo": "ciao"}, headers=io_)
        assert r.status_code == 200 and r.headers["x-voce-sintetica"] == "si"
        audio, sr = soundfile.read(io.BytesIO(r.content))
        assert sr == 22050 and 1.3 < len(audio) / sr < 1.7
        assert len(motore.filigrane) == 1

        assert c.post("/sintesi", json={"testo": "x" * 1201}, headers=io_).status_code == 422
        assert c.delete("/profilo", headers=io_).json() == {"eliminato": True}
        assert c.post("/sintesi", json={"testo": "ciao"}, headers=io_).status_code == 409


def test_token_corto():
    with pytest.raises(SystemExit):
        crea_app("corto", object())
