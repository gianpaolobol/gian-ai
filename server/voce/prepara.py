"""Prepara la voce personale.

  python prepara.py modelli                 scarica il convertitore OpenVoice V2
  python prepara.py profilo registrazione   crea il profilo dal campione (wav; per m4a serve ffmpeg)
  python prepara.py prova                   genera dati/prova.wav da ascoltare
  python prepara.py elimina                 cancella profilo e prove (revoca)
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from motore import DATI, MODELLI, Motore

PROVA = "Ciao, sono Gian AI. Questa è la mia voce ricreata al computer: dimmi tu quanto mi somiglia."


def main(a):
    comando = a[0] if a else ""
    if comando == "modelli":
        from huggingface_hub import snapshot_download
        snapshot_download("myshell-ai/OpenVoiceV2", allow_patterns=["converter/*"], local_dir=MODELLI)
    elif comando == "profilo" and len(a) == 2:
        campione = Path(a[1])
        if campione.suffix.lower() == ".wav":
            Motore().crea_profilo(campione)
        else:
            with tempfile.TemporaryDirectory() as t:
                wav = Path(t) / "campione.wav"
                subprocess.run(["ffmpeg", "-v", "error", "-i", str(campione), "-ac", "1", "-ar", "22050", str(wav)], check=True)
                Motore().crea_profilo(wav)
        print("Profilo creato.")
    elif comando == "prova":
        (DATI / "prova.wav").write_bytes(Motore().sintesi(PROVA))
        print("Ascolta dati/prova.wav")
    elif comando == "elimina":
        for f in ("profilo.pt", "prova.wav"):
            (DATI / f).unlink(missing_ok=True)
        print("Profilo eliminato. Cancella anche la registrazione originale, se non ti serve.")
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
