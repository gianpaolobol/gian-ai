import { describe, expect, it } from 'vitest';
import { ATTESA_MS, creaAscolto, haParlato } from '@/lib/ascolto';
import { nomiDaRicordi, ripulisci, suggerimento } from '@/server/trascrizione';

/** Fa sentire una sequenza [secondi, dB] a passi di 120 ms, con le piccole variazioni di una stanza vera. */
function prova(parti: [number, number][]) {
  const a = creaAscolto(0);
  let t = 0;
  for (const [sec, db] of parti) {
    for (const fine = t + sec * 1000; t < fine; t += 120) {
      // il parlato ha buchi tra le sillabe
      const v = db > -35 && Math.floor(t / 120) % 4 === 3 ? db - 14 : db + ((t / 120) % 3) - 1;
      const esito = a.senti(v, t);
      if (esito !== 'continua') return [esito, Math.round(t / 100) / 10];
    }
  }
  return ['continua', t / 1000];
}

describe('fine della frase', () => {
  it('chiude due secondi dopo la fine, non nelle pause brevi', () => {
    const [esito, quando] = prova([[0.5, -65], [3, -28], [1.2, -65], [2, -28], [5, -65]]);
    expect(esito).toBe('finito');
    expect(quando).toBeGreaterThan(8.4); expect(quando).toBeLessThan(9.2);
  });
  it('sente chi parla piano in una stanza silenziosa', () => {
    expect(prova([[0.6, -70], [3, -43], [4, -70]])[0]).toBe('finito');
  });
  it('si ferma anche con un rumore di fondo continuo', () => {
    const [esito, quando] = prova([[1, -38], [4, -18], [20, -38]]);
    expect(esito).toBe('finito'); expect(quando).toBeLessThan(12);
  });
  it('non taglia una frase lunga detta senza pause', () => {
    expect(prova([[0.3, -60], [40, -28]])[0]).toBe('continua');
  });
  it('senza voce smette da solo', () => {
    const [esito, quando] = prova([[20, -65]]);
    expect(esito).toBe('silenzio'); expect(quando).toBeGreaterThanOrEqual(ATTESA_MS / 1000);
  });
});

it('riconosce una registrazione senza voce', () => {
  const stanza = Array.from({ length: 40 }, (_, i) => -52 + (i % 4));
  expect(haParlato(stanza)).toBe(false);
  expect(haParlato([...stanza, -100, -20])).toBe(false); // un colpo solo
  expect(haParlato([...stanza, -42, -40, -41])).toBe(true); // voce bassa
  expect(haParlato([])).toBe(true);
});

describe('testo trascritto', () => {
  it('prende i nomi propri dalla memoria, non le parole comuni', () => {
    const nomi = nomiDaRicordi([
      { id: 1, tipo: 'fatto', testo: 'Lavora con Three.js e PHP a Bologna' },
      { id: 2, tipo: 'regola', testo: 'Preferisce risposte brevi' },
      { id: 3, tipo: 'fatto', testo: 'GitHub ospita il progetto Penna Viva.' },
    ]);
    expect(nomi).toEqual(['Three.js', 'PHP', 'Bologna', 'GitHub', 'Penna Viva']);
    expect(suggerimento(nomi)).toContain('Penna Viva');
  });
  it('resta entro lo spazio che Whisper legge', () => {
    const molti = Array.from({ length: 300 }, (_, i) => ({ id: i, tipo: 'fatto' as const, testo: `usa Nome${i}` }));
    expect(suggerimento(nomiDaRicordi(molti)).length).toBeLessThan(600);
  });
  it('toglie il silenzio e le frasi inventate', () => {
    const via = (t: string, s?: any[]) => ripulisci(t, s, suggerimento([]));
    expect(via('Sottotitoli creati dalla comunità Amara.org')).toBe('');
    expect(via('Grazie per aver guardato il video!')).toBe('');
    expect(via('x', [{ text: ' Che ore sono?', no_speech_prob: 0.1, avg_logprob: -0.2 }, { text: ' Grazie.', no_speech_prob: 0.9, avg_logprob: -1.4 }])).toBe('Che ore sono?');
    expect(via('Ciao Gian AI, ho una domanda.')).toBe('');
    expect(via('Scrivi grazie a Marco per i sottotitoli')).toBe('Scrivi grazie a Marco per i sottotitoli');
    expect(via('Grazie.')).toBe('Grazie.');
  });
});
