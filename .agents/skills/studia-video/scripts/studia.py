"""[Codex] Sottotitoli per Gian AI. Uso locale, un video alla volta."""
import argparse
from html import escape
import os
from pathlib import Path
import re
import subprocess as sp
import sys
import tempfile
from urllib.parse import parse_qs, urlsplit


MAX = 2_000_000
SOCIAL = {
    'instagram.com': r'/(?:reel|p|tv)/[\w-]+/?',
    'tiktok.com': r'/@[\w.-]+/video/[0-9]+/?',
    'x.com': r'/\w+/status/[0-9]+/?',
    'twitter.com': r'/\w+/status/[0-9]+/?',
    'facebook.com': r'/(?:reel|[\w.-]+/videos)/[0-9]+/?',
}


def pubblico(url):
    u = urlsplit(url)
    host = u.netloc.lower().removeprefix('www.')
    if u.scheme != 'https' or not url.isascii() or any(c.isspace() for c in url):
        raise ValueError
    if host in ('youtube.com', 'm.youtube.com', 'youtu.be'):
        if host == 'youtu.be':
            ident = u.path[1:]
        elif u.path == '/watch':
            ident, = parse_qs(u.query, max_num_fields=50).get('v', [])
        elif u.path.startswith(('/shorts/', '/live/', '/embed/')):
            ident = u.path.split('/', 2)[2]
        else:
            raise ValueError
        if re.fullmatch(r'[A-Za-z0-9_-]{11}', ident):
            return 'https://www.youtube.com/watch?v=' + ident
    if host in SOCIAL and re.fullmatch(SOCIAL[host], u.path, re.ASCII):
        return 'https://' + host + u.path
    raise ValueError


def esegui(args, cartella, limite):
    sp.run(args, cwd=cartella, check=True, timeout=limite, stdin=sp.DEVNULL,
           stdout=sp.DEVNULL, stderr=sp.DEVNULL)


def scarica(url, lingua, tmp):
    if not re.fullmatch('[a-z]{2,3}(-[A-Za-z0-9]{2,8})?', lingua):
        raise ValueError
    # Solo sottotitoli. Nessun cookie, configurazione personale, playlist o audio.
    esegui([sys.executable, '-m', 'yt_dlp', '--ignore-config', '--no-plugin-dirs',
            '--no-cache-dir', '--no-playlist', '--skip-download', '--write-subs',
            '--write-auto-subs', '--sub-langs', lingua, '--sub-format', 'vtt/srt',
            '--max-filesize', str(MAX), '--socket-timeout', '12', '--retries', '0',
            '--extractor-retries', '0', '--no-progress', '-o', 'clip.%(ext)s',
            '--', pubblico(url)], tmp, 90)
    for ext in ('.vtt', '.srt'):
        file = tmp / ('clip.' + lingua + ext)
        if file.is_file():
            return file
    raise ValueError


def ascolta(file, modello, lingua, tmp):
    if not modello or not modello.is_file() or not re.fullmatch('[a-z]{2}', lingua):
        raise ValueError
    # Nessun URL come input di ffmpeg. Esclusi manifesti e playlist.
    esegui(['ffmpeg', '-nostdin', '-v', 'error', '-protocol_whitelist', 'file',
            '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,wav,flac,ogg,aac',
            '-i', str(file.resolve()), '-vn', '-ac', '1', '-ar', '16000',
            '-c:a', 'pcm_s16le', '-t', '3601', 'audio.wav'], tmp, 180)
    if (tmp / 'audio.wav').stat().st_size > 3600 * 32000 + 1024:
        raise ValueError
    esegui(['whisper-cli', '-m', str(modello.resolve()), '-l', lingua, '-f', 'audio.wav',
            '-ovtt', '-of', 'clip'], tmp, 3600)
    return tmp / 'clip.vtt'


# [Codex] Validare ogni blocco originale prima di scrivere. I lettori tolleranti
# possono scartare intere battute senza segnalarlo al chiamante.
TEMPO = re.compile(r'(?:(\d{1,3}):)?([0-5]\d):([0-5]\d)[.,](\d{3})', re.ASCII)
TAG = re.compile(r'</?(?:b|i|u|ruby|rt|c|v|lang)>|<c(?:\.[\w-]+)+>|<(?:v|lang) [^<>\n]{1,160}>'
                 r'|<(?:\d{1,3}:)?[0-5]\d:[0-5]\d\.\d{3}>', re.ASCII | re.I)


def tempo(valore):
    m = TEMPO.fullmatch(valore)
    if not m:
        raise ValueError
    h, m, s, ms = map(int, m.groups('0'))
    return (h, m, s, ms), f'{h:02}:{m:02}:{s:02}.{ms:03}'


def normalizza(file):
    if file.stat().st_size > MAX:
        raise ValueError
    testo = file.read_text(encoding='utf-8-sig').strip()
    blocchi = re.split(r'\n(?:[ \t]*\n)+', testo)
    righe = ['WEBVTT', '']
    ultimo = (0, 0, 0, 0)
    for i, blocco in enumerate(blocchi, 1):
        parti = blocco.strip().split('\n')
        if re.match(r'^(WEBVTT|NOTE|STYLE|REGION)(\s|$)', parti[0]) and '-->' not in blocco:
            continue
        if '-->' not in parti[0]:
            parti = parti[1:]
        try:
            da, freccia, a, *_ = parti[0].split()
            inizio, t = tempo(da)
            fine, f = tempo(a)
            if freccia != '-->' or fine <= inizio or inizio < ultimo:
                raise ValueError
            ultimo = inizio
            contenuto = '\n'.join(parti[1:])
            if '-->' in contenuto:
                raise ValueError
            # Rimuovere solo marcatori noti prima di decodificare una volta.
            pulito = TAG.sub('', contenuto).replace('&nbsp;', ' ').replace('&lt;', '<')
            pulito = pulito.replace('&gt;', '>').replace('&amp;', '&')
            pulito = '\n'.join(r for r in pulito.split('\n') if r.strip())
            if not pulito.strip():
                raise ValueError
            righe.extend([f'{t} --> {f}', escape(pulito, quote=False), ''])
        except (ValueError, IndexError):
            raise BloccoErrato(i) from None
    dati = ('\n'.join(righe) + '\n').encode()
    if len(righe) <= 2 or len(dati) > MAX:
        raise ValueError
    return dati


class BloccoErrato(ValueError):
    """Indice del blocco, senza mai includerne il contenuto."""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('fonte', help='Link HTTPS pubblico completo o file locale')
    parser.add_argument('uscita', type=Path, help='Nuovo file .vtt')
    parser.add_argument('--lingua', default='it')
    parser.add_argument('--modello', type=Path, help='Modello whisper.cpp locale per audio/video')
    a = parser.parse_args()
    if a.uscita.suffix.lower() != '.vtt':
        parser.error('Scegli un nuovo file .vtt')
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        if '://' in a.fonte:
            file = scarica(a.fonte, a.lingua, tmp)
        else:
            file = Path(a.fonte)
            if not file.is_file():
                raise ValueError
            if file.suffix.lower() not in ('.srt', '.vtt'):
                file = ascolta(file, a.modello, a.lingua, tmp)
        dati = normalizza(file)
        with open(a.uscita, 'xb', opener=lambda p, f: os.open(p, f, 0o600)) as out:
            out.write(dati)
    print('VTT pronto. Controlla il testo prima di condividerlo.')


if __name__ == '__main__':
    try:
        main()
    except FileExistsError:
        sys.exit('Il file esiste già. Scegli un nome diverso.')
    except FileNotFoundError:
        sys.exit('Verifica i percorsi e, per i media locali, FFmpeg e whisper-cli.')
    except BloccoErrato as e:
        sys.exit(f'Blocco {e} non valido. Conversione interrotta senza scrivere il file.')
    except (ValueError, OSError, sp.SubprocessError):
        sys.exit('Trascrizione non disponibile. Controlla formato, lingua e accesso. '
                 'Usa SRT/VTT UTF-8 fino a 2 MB oppure un file locale autorizzato fino a un’ora con modello.')
