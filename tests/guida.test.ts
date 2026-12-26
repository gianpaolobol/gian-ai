import { describe, expect, it } from 'vitest';
import { guidaApp, parlaDiSe } from '@/server/guida';

describe('Gian AI sa come funziona', () => {
  it('riconosce le domande sull’app', () => {
    for (const t of ['Allora, se io vado in un\'altra app, tu mi ascolti? O non mi ascolti?', 'se vado in un’altra app mi senti?', 'Cosa sai fare?', 'puoi ricordarmi una cosa domani?', 'Come funzioni?', 'posso caricare una foto?', 'La registrazione continua se blocco il telefono?', 'Che cos’è Gian AI?', 'Perché non riesci a navigare direttamente e prendere informazioni dai social?', 'Hai accesso a Instagram?']) expect(parlaDiSe(t), t).toBe(true);
  });
  it('non appesantisce le altre domande', () => {
    for (const t of ['Quanti metri sono un chilometro?', 'Scrivi un sollecito per la fattura 12', 'Che differenza c’è fra SCIA e permesso di costruire?', 'Puoi riassumere questo testo?']) expect(parlaDiSe(t), t).toBe(false);
    expect(guidaApp('Quanti metri sono un chilometro?').length).toBeLessThan(120);
  });
  it('dice solo ciò che l’app fa oggi, mai funzioni future', () => {
    const g = guidaApp('mi ascolti?');
    expect(g).toMatch(/altra app .*registrazione si ferma/);
    expect(g).not.toMatch(/iPhone|TestFlight|Previsto|disponibile/);
    expect(g.length).toBeLessThan(4_600);
  });
  it('parlando di repo nessuna AI promette un tasto', () => {
    expect(guidaApp('aggiungi una cosa alla repo')).toMatch(/non prometterlo mai.*Crea una repo chiamata nome/s);
    expect(guidaApp('Come funziona Gian AI con GitHub?')).toContain('non prometterlo mai');
    expect(guidaApp('Che tempo fa?')).not.toContain('repository');
  });
});
