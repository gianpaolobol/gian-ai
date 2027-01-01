// [Codex] L'anteprima resta modificabile prima dell'invio come gli altri documenti.
const TEMPO = /^(?:(\d{1,3}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/;
const TAG = /<\/?(?:b|i|u|ruby|rt|c|v|lang)>|<c(?:\.[\w-]+)+>|<(?:v|lang) [^<>\n]{1,160}>|<(?:\d{1,3}:)?[0-5]\d:[0-5]\d\.\d{3}>/gi;
function millis(t: string) {
  const m = TEMPO.exec(t);
  return m ? ((Number(m[1] ?? 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]) : NaN;
}
const due = (n: number) => String(n).padStart(2, '0');
function minuto(ms: number) {
  const s = Math.floor(ms / 1000);
  return '[' + (s >= 3600 ? Math.floor(s / 3600) + ':' + due(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + due(s % 60) + (ms % 1000 ? '.' + String(ms % 1000).padStart(3, '0') : '') + ']';
}

export function sottotitoli(testo: string) {
  let fine = -1, precedente = '', parziale = false, inizio = -1;
  let corpo = '';
  for (const blocco of testo.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n(?:[ \t]*\n)+/)) {
    const righe = blocco.trim().split('\n');
    if (/^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(righe[0]) && !blocco.includes('-->')) continue;
    if (!righe[0].includes('-->')) righe.shift();
    const [da, freccia, a] = (righe.shift() ?? '').trim().split(/\s+/);
    const t = millis(da), f = millis(a);
    if (freccia !== '-->' || !(f > t) || t < inizio) { parziale = true; continue; }
    if (righe.some(r => r.includes('-->'))) parziale = true;
    const parole = righe.map(r => r.replace(TAG, '').replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim()).filter(Boolean);
    if (!parole.length) { parziale = true; continue; }
    // Nei sottotitoli scorrevoli la riga precedente rimane spesso sullo schermo.
    if (t <= fine + 100 && fine >= 0 && parole.length > 1 && parole[0] === precedente) parole.shift();
    precedente = parole.at(-1)!;
    inizio = t; fine = f;
    const riga = minuto(t) + ' ' + parole.join(' ') + '\n';
    if (corpo.length + riga.length > 7900) { corpo += riga.slice(0, 7900 - corpo.length); parziale = true; break; }
    corpo += riga;
  }
  if (!corpo) throw new Error('Nessuna battuta valida. Scegli sottotitoli SRT o WebVTT in UTF-8.');
  return (parziale ? '[Estratto parziale] ' : '') + 'Sottotitoli video, solo testo con tempi.\n' + corpo.trimEnd();
}
