# [Codex] Test HTTP solo su loopback con estrazione simulata.
import http.client
import threading
import subprocess
import unittest
from unittest.mock import patch
from ponte import Ponte

SITO = 'http://localhost:8099'
VIDEO = 'https://www.youtube.com/watch?v=abcdefghijk'


class TestPonte(unittest.TestCase):
    def setUp(self):
        self.server = Ponte(SITO, porta=0)
        self.thread = threading.Thread(target=self.server.serve_forever, args=(0.02,))
        self.thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.thread.join)
        self.addCleanup(self.server.shutdown)

    def richiesta(self, url=VIDEO, metodo='POST', **headers):
        conn = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=3)
        try:
            conn.request(metodo, '/sottotitoli', url, {
                'Origin': SITO, 'Content-Type': 'application/x-gian-video', **headers})
            r = conn.getresponse()
            return r.status, r.getheader('Access-Control-Allow-Origin'), r.read()
        finally:
            conn.close()

    @patch('ponte.estrai', return_value=b'WEBVTT\n')
    def test_origine_e_video(self, estrai):
        self.assertEqual(self.richiesta('', 'OPTIONS'), (204, SITO, b''))
        self.assertEqual(self.richiesta(Origin='https://altro.example'), (403, None, b''))
        self.assertEqual(self.richiesta(Host='altro.example')[0], 403)
        self.assertEqual(self.richiesta(**{'Content-Type': 'text/plain'})[0], 403)
        for link in ['file:///tmp/esempio', 'https://example.org/', VIDEO + '&si=privato']:
            self.assertEqual(self.richiesta(link)[0], 400)
        estrai.assert_not_called()
        self.assertEqual(self.richiesta(), (200, SITO, b'WEBVTT\n'))
        estrai.assert_called_once_with(VIDEO, 'it')

    def test_recupero_interrotto(self):
        for errore, stato in [(subprocess.TimeoutExpired('privato', 90), 504),
                              (subprocess.CalledProcessError(1, 'privato'), 502),
                              (OSError('privato'), 502)]:
            with patch('ponte.estrai', side_effect=errore):
                self.assertEqual(self.richiesta(), (stato, SITO, b''))

    @patch('ponte.estrai', side_effect=ValueError('privato'))
    def test_errore_senza_testo(self, estrai):
        self.assertEqual(self.richiesta(), (422, SITO, b''))
        with self.server.libero:
            self.assertEqual(self.richiesta()[0], 429)
        estrai.assert_called_once()


if __name__ == '__main__':
    unittest.main()
