/**
 * Legge un valore scritto in JavaScript senza eseguirlo: oggetti, elenchi, testi, numeri, commenti e virgole finali.
 * Tutto il resto (funzioni, variabili, calcoli) è un errore. Mai `eval`: il file arriva da un altro repository.
 */
export function leggiCostante(sorgente: string, nome: string): unknown {
  if (!/^[A-Za-z_$][\w$]*$/.test(nome)) throw new Error('nome della costante non valido');
  const inizio = new RegExp(`(?:^|\\n)\\s*(?:export\\s+)?const\\s+${nome.replace(/\$/g, '\\$')}\\s*(?::[^=\\n]+)?=\\s*`).exec(sorgente);
  if (!inizio) throw new Error(`la costante ${nome} non c’è più`);
  let i = inizio.index + inizio[0].length, passi = 0;
  const male = () => new Error(`la costante ${nome} contiene qualcosa che non è un dato`);
  const salta = () => { for (;;) { const m = /^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)/.exec(sorgente.slice(i, i + 5_000)); if (!m) return; i += m[0].length; } };
  const testo = (): string => {
    const v = sorgente[i++]; let e = '';
    for (;;) {
      const c = sorgente[i++]; if (c === undefined) throw male(); if (c === v) return e;
      if (v === '`' && c === '$' && sorgente[i] === '{') throw male();
      if (c !== '\\') { e += c; continue; }
      const d = sorgente[i++];
      if (d === 'u') { const h = /^[0-9a-f]{4}/i.exec(sorgente.slice(i, i + 4)); if (!h) throw male(); e += String.fromCharCode(parseInt(h[0], 16)); i += 4; } else if (d !== '\n') e += ({ n: '\n', t: '\t', r: '' } as Record<string, string>)[d] ?? d;
    }
  };
  const valore = (fondo: number): unknown => {
    if (++passi > 200_000 || fondo > 30) throw male();
    salta(); const c = sorgente[i];
    if (c === '"' || c === "'" || c === '`') return testo();
    if (c === '[') { i++; const e: unknown[] = []; for (;;) { salta(); if (sorgente[i] === ']') { i++; return e; } e.push(valore(fondo + 1)); salta(); if (sorgente[i] === ',') i++; else if (sorgente[i] !== ']') throw male(); } }
    if (c === '{') {
      i++; const e: Record<string, unknown> = Object.create(null);
      for (;;) {
        salta(); if (sorgente[i] === '}') { i++; return e; }
        let k: string; if (sorgente[i] === '"' || sorgente[i] === "'") k = testo(); else { const m = /^[\p{L}_$][\p{L}\p{N}_$]*|^\d+/u.exec(sorgente.slice(i, i + 200)); if (!m) throw male(); k = m[0]; i += k.length; }
        salta(); if (sorgente[i++] !== ':') throw male(); e[k] = valore(fondo + 1); salta(); if (sorgente[i] === ',') i++; else if (sorgente[i] !== '}') throw male();
      }
    }
    const m = /^(?:-?\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?|true|false|null|undefined)(?![\w$.(])/i.exec(sorgente.slice(i, i + 60)); if (!m) throw male(); i += m[0].length;
    return m[0] === 'true' ? true : m[0] === 'false' ? false : /^[nu]/.test(m[0]) ? null : Number(m[0].replace(/_/g, ''));
  };
  const v = valore(0); salta();
  // Dopo il dato ci deve essere la fine dell'istruzione: `as const` va bene, un calcolo no.
  if (!/^(;|$|as const|(export|const|function|import|let|var|async|class|type)\b)/.test(sorgente.slice(i, i + 20))) throw male();
  return v;
}
