# [Codex] Nessuna chiamata a social, modelli o servizi.
import unittest
from unittest.mock import patch
from pathlib import Path
import tempfile
import studia


class Video(unittest.TestCase):
    def test_formati(self):
        for url in ('youtu.be/abcdefghijk?si=esempio', 'www.youtube.com/shorts/abcdefghijk',
                    'm.youtube.com/watch?v=abcdefghijk&list=altro'):
            self.assertEqual(studia.pubblico('https://' + url), 'https://www.youtube.com/watch?v=abcdefghijk')
        for percorso in ('instagram.com/reel/abc/', 'facebook.com/reel/123', 'x.com/esempio/status/123',
                         'www.tiktok.com/@esempio/video/123'):
            self.assertNotIn('?', studia.pubblico('https://' + percorso + '?tracking=abc'))

    def test_confini(self):
        for url in ('http://youtu.be/abcdefghijk', 'https://youtu.be.evil.example/abcdefghijk',
                    'https://x.com@localhost/esempio/status/123', 'file:///tmp/x',
                    'https://www.youtube.com/playlist?list=foo', 'https://instagram.com/reel/../'):
            with self.assertRaises(ValueError):
                studia.pubblico(url)

    def test_sottotitoli(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'prova.srt'
            p.write_text('1\n00:00:34,200 --> 00:00:36,000\nCittà\n\n', encoding='utf8')
            dati = studia.normalizza(p)
            self.assertIn('00:00:34.200 --> 00:00:36.000\nCittà', dati.decode())
            q = p.with_suffix('.vtt')
            q.write_bytes(dati)
            self.assertEqual(studia.normalizza(q), dati)
            p.write_bytes(b'X' * (studia.MAX + 1))
            with self.assertRaises(ValueError):
                studia.normalizza(p)

    @patch('studia.esegui')
    def test_solo_testo(self, run):
        with tempfile.TemporaryDirectory() as d:
            tmp = Path(d)
            url = 'https://youtu.be/abcdefghijk?si=estraneo'
            with self.assertRaises(ValueError):
                studia.scarica(url, 'it', tmp)
            args = run.call_args.args[0]
            self.assertIn('--skip-download', args)
            self.assertIn('--no-playlist', args)
            self.assertIn('--ignore-config', args)
            self.assertNotIn('estraneo', str(args))
            self.assertEqual(run.call_count, 1)
            p = tmp / 'clip.it.vtt'
            p.write_text('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nDati\n')
            self.assertEqual(studia.scarica(url, 'it', tmp), p)
            with self.assertRaises(ValueError):
                studia.scarica(url, '.*', tmp)

    def test_nessuna_sovrascrittura(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'esempio.vtt'
            p.write_text('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nEsempio\n')
            with patch('sys.argv', ['studia', str(p), str(p)]), self.assertRaises(FileExistsError):
                studia.main()


    def test_estrattore_offline(self):
        # [Codex] Esegue il vero yt-dlp su metadati sintetici con traccia incorporata.
        import json
        with tempfile.TemporaryDirectory() as d:
            tmp = Path(d)
            info = tmp / 'finto.info.json'
            info.write_text(json.dumps({
                'id': 'abcdefghijk', 'title': 'Dimostrazione', 'extractor': 'youtube',
                'extractor_key': 'Youtube', 'webpage_url': 'https://www.youtube.com/watch?v=abcdefghijk',
                'url': 'https://example.invalid/video.mp4', 'ext': 'mp4',
                'subtitles': {'it': [{'ext': 'vtt', 'data': 'WEBVTT\n\n00:00:34.000 --> 00:00:40.000\nProva\n'}]},
            }))
            vero = studia.esegui

            def simulato(args, cwd, limite):
                vero([*args[:-2], '--load-info-json', str(info)], cwd, limite)

            with patch('studia.esegui', simulato):
                file = studia.scarica('https://youtu.be/abcdefghijk', 'it', tmp)
                self.assertIn(b'Prova', studia.normalizza(file))


if __name__ == '__main__':
    unittest.main()
