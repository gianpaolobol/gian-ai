"""Testo italiano -> voce base Kokoro -> timbro del proprietario con OpenVoice V2. Tutto in locale."""
import os
import sys
import tempfile
import threading
from pathlib import Path

RADICE = Path(__file__).resolve().parent
DATI = RADICE / "dati"          # campione e profilo: mai nel repository
MODELLI = RADICE / "modelli"
PROFILO = DATI / "profilo.pt"
COMMIT_OPENVOICE = "74a1d147b17a8c3092dd5430504bd83ef6c7eb23"
FILIGRANA = "GIAI"              # marchio inaudibile: 4 caratteri = 32 bit, basta un secondo di audio
FRASE_BASE = ("Questa è una frase di prova, letta con calma, che serve a riconoscere il timbro di partenza. "
              "Più è lunga e varia, più il risultato finale è fedele.")

sys.path.insert(0, str(RADICE / "OpenVoice"))


class ProfiloAssente(Exception):
    pass


class VoceBase:
    """Kokoro 82M (Apache 2.0). Voce italiana maschile, 24 kHz."""

    def __init__(self, dispositivo, voce="im_nicola"):
        from kokoro import KPipeline
        self.pipeline = KPipeline(lang_code="i", repo_id="hexgrad/Kokoro-82M", device=dispositivo)
        self.voce = voce

    def __call__(self, testo, percorso):
        import numpy as np
        import soundfile
        parti = [np.asarray(r.audio) for r in self.pipeline(testo, voice=self.voce) if r.audio is not None]
        if not parti:
            raise ValueError("nessun audio")
        soundfile.write(percorso, np.concatenate(parti), 24_000)


class Motore:
    def __init__(self, base=None, convertitore=None, profilo=PROFILO):
        import torch
        self.dispositivo = "cuda:0" if torch.cuda.is_available() else "cpu"
        self.profilo = Path(profilo)
        self.blocco = threading.Lock()
        if convertitore is None:
            from openvoice.api import ToneColorConverter
            cartella = MODELLI / "converter"
            convertitore = ToneColorConverter(str(cartella / "config.json"), device=self.dispositivo)
            convertitore.load_ckpt(str(cartella / "checkpoint.pth"))
        self.convertitore = convertitore
        self.base = base or VoceBase(self.dispositivo.split(":")[0])
        self.timbro_base = None

    def crea_profilo(self, campione):
        """Ricava il timbro dal campione. Sovrascrive il profilo precedente."""
        self.profilo.parent.mkdir(parents=True, exist_ok=True)
        with self.blocco:
            self.convertitore.extract_se([str(campione)], str(self.profilo))
        if os.name == "posix":
            self.profilo.chmod(0o600)

    def elimina_profilo(self):
        """Revoca: senza profilo la voce non può più essere generata."""
        with self.blocco:
            cera = self.profilo.exists()
            self.profilo.unlink(missing_ok=True)
        return cera

    def sintesi(self, testo):
        import torch
        with self.blocco, tempfile.TemporaryDirectory() as t:
            if not self.profilo.exists():
                raise ProfiloAssente()
            timbro = torch.load(self.profilo, map_location=self.dispositivo, weights_only=True)
            partenza, arrivo = os.path.join(t, "base.wav"), os.path.join(t, "voce.wav")
            if self.timbro_base is None:
                self.base(FRASE_BASE, partenza)
                self.timbro_base = self.convertitore.extract_se([partenza])
            self.base(testo, partenza)
            self.convertitore.convert(partenza, self.timbro_base, timbro, arrivo, message=FILIGRANA)
            return Path(arrivo).read_bytes()
