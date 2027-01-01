"""[Codex] Collegamento locale opzionale per la chat web. Solo URL pubblici."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import studia

PORTA = 47832


def origine(valore):
    if not re.fullmatch(r'(?:https://[a-z0-9.-]+|http://(?:localhost|127\.0\.0\.1))(?::[0-9]{1,5})?', valore):
        raise argparse.ArgumentTypeError('Indica la sola origine HTTPS della chat o localhost in sviluppo.')
    return valore


def estrai(url, lingua):
    with tempfile.TemporaryDirectory() as d:
        return studia.normalizza(studia.scarica(url, lingua, Path(d)))


class Richiesta(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Non registrare URL o sottotitoli.

    def ammessa(self):
        return (self.path == '/sottotitoli' and
                self.headers.get_all('Host') == [f'127.0.0.1:{self.server.server_port}'] and
                self.headers.get_all('Origin') == [self.server.origine])

    def rispondi(self, stato, corpo=b''):
        self.send_response(stato)
        self.send_header('Cache-Control', 'no-store')
        if self.ammessa():
            self.send_header('Access-Control-Allow-Origin', self.server.origine)
            if self.command == 'OPTIONS':
                self.send_header('Access-Control-Allow-Methods', 'POST')
                self.send_header('Access-Control-Allow-Headers', 'Content-Type')
                self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.send_header('Content-Type', 'text/vtt; charset=utf-8')
        self.send_header('Content-Length', str(len(corpo)))
        self.end_headers()
        if corpo:
            self.wfile.write(corpo)

    def do_OPTIONS(self):
        self.rispondi(204 if self.ammessa() else 403)

    def do_POST(self):
        if not self.ammessa() or self.headers.get_all('Content-Type') != ['application/x-gian-video']:
            return self.rispondi(403)
        lunghezze = self.headers.get_all('Content-Length', [])
        if len(lunghezze) != 1 or not re.fullmatch('[1-9][0-9]{0,3}', lunghezze[0]) or 'Transfer-Encoding' in self.headers:
            return self.rispondi(400)
        try:
            url = self.rfile.read(int(lunghezze[0])).decode('ascii')
            if len(url) != int(lunghezze[0]) or studia.pubblico(url) != url:
                raise ValueError
        except ValueError:
            return self.rispondi(400)
        if not self.server.libero.acquire(blocking=False):
            return self.rispondi(429)
        try:
            dati = estrai(url, self.server.lingua)
        except subprocess.TimeoutExpired:
            return self.rispondi(504)
        except (OSError, subprocess.SubprocessError):
            return self.rispondi(502)
        except ValueError:
            return self.rispondi(422)
        finally:
            self.server.libero.release()
        self.rispondi(200, dati)


class Ponte(ThreadingHTTPServer):
    def __init__(self, sito, lingua='it', porta=PORTA):
        self.origine = origine(sito)
        self.lingua = lingua
        self.libero = threading.Lock()
        super().__init__(('127.0.0.1', porta), Richiesta)

    def get_request(self):
        client, indirizzo = super().get_request()
        client.settimeout(10)
        return client, indirizzo

    def handle_error(self, request, client_address):
        # Il browser può abbandonare una richiesta durante l'estrazione.
        pass


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--origine', required=True, type=origine)
    parser.add_argument('--lingua', default='it')
    a = parser.parse_args()
    with Ponte(a.origine, a.lingua) as server:
        print('Studia video attivo su questo computer. Ctrl+C per fermarlo.')
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
