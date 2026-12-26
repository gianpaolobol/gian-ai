import type { Punto } from './lingua';
/** Un ambiente rettangolare, misurato sugli assi dei muri. */
export type Stanza = { nome: string; o: Punto; l: number; h: number };
export type Muro = { a: Punto; b: Punto; s: number };
const vicino = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Dai rettangoli ai muri: esterni dove un lato non confina con nulla, tramezzi dove due stanze si toccano. */
export function muriDi(stanze: Stanza[], fuori: number, dentro: number): Muro[] {
  const m: Muro[] = [];
  for (const vert of [true, false]) {
    const lati = stanze.flatMap((s) => { const [x, y, l, h] = vert ? [s.o[0], s.o[1], s.l, s.h] : [s.o[1], s.o[0], s.h, s.l]; return [{ q: x, da: y, a: y + h }, { q: x + l, da: y, a: y + h }]; }), quote = [...new Set(lati.map((x) => Number(x.q.toFixed(6))))];
    for (const q of quote) {
      const qui = lati.filter((x) => vicino(x.q, q)), t = [...new Set(qui.flatMap((x) => [Number(x.da.toFixed(6)), Number(x.a.toFixed(6))]))].sort((a, b) => a - b); let prima: Muro | null = null, fine = NaN;
      for (let i = 0; i + 1 < t.length; i++) { const c = (t[i] + t[i + 1]) / 2, n = qui.filter((x) => x.da < c && x.a > c).length; if (!n) continue; const s = n > 1 ? dentro : fuori, P = (v: number): Punto => (vert ? [q, v] : [v, q]); if (prima && prima.s === s && vicino(fine, t[i])) prima.b = P(t[i + 1]); else m.push((prima = { a: P(t[i]), b: P(t[i + 1]), s })); fine = t[i + 1]; }
    }
  }
  return m;
}

export type Alloggio = { stanze: Stanza[]; porte: { o: Punto; l: number; verso: Punto }[]; finestre: { o: Punto; l: number }[]; L: number; H: number };
const GIORNO = /soggiorn|living|sala|salott|pranz|open|ingress|cucin|studio|uffic|negozi/i, BAGNO = /bagn|wc|lavander|servizi/i, PASSO = /disimpegn|corridoi/i, CUCINA = /cucin/i;
const tondo = (x: number) => Math.round(x * 20) / 20;
/**
 * Compone un alloggio da un elenco di ambienti con le loro superfici nette, in metri: zona giorno da un lato, zona notte
 * dall'altro lungo un disimpegno. Ogni stanza ha porta e finestra su un muro esterno. È uno schema valido da cui partire, non un progetto.
 */
export function componiAlloggio(voci: { nome: string; mq: number }[], fuori = 0.3, dentro = 0.1): Alloggio {
  const passo = voci.find((v) => PASSO.test(v.nome)), altre = voci.filter((v) => v !== passo), giorno = altre.filter((v) => GIORNO.test(v.nome)), notte = altre.filter((v) => !GIORNO.test(v.nome));
  if (!giorno.length) giorno.push(notte.shift()!);
  giorno.sort((a, b) => Number(CUCINA.test(a.nome)) - Number(CUCINA.test(b.nome)) || b.mq - a.mq);
  // La superficie sull'asse dei muri è un po' più grande di quella netta: si parte da una stima e poi si corregge misurando.
  const lordo = new Map(altre.map((v) => [v, v.mq * 1.08])), netto = (l: number, h: number, fl: number, fh: number) => (l - (dentro * (2 - fl) + fuori * fl) / 2) * (h - (dentro * (2 - fh) + fuori * fh) / 2);
  const c = 1.2; let e: Alloggio = { stanze: [], porte: [], finestre: [], L: 0, H: 0 };
  for (let giro = 0; giro < 12; giro++) {
    const S = (v: { nome: string; mq: number }[]) => v.reduce((s, x) => s + lordo.get(x)!, 0), sg = S(giorno), stanze: Stanza[] = [], porte: Alloggio['porte'] = [], finestre: Alloggio['finestre'] = [];
    // Sopra e sotto il disimpegno: le stanze si dividono in due file di larghezza simile.
    const file: (typeof notte)[] = [[], []]; for (const v of [...notte].sort((a, b) => b.mq - a.mq)) file[S(file[0]) <= S(file[1]) ? 0 : 1].push(v); if (notte.length === 1) file[1] = [];
    const corridoio = notte.length > 1, tot = sg + S(notte), H = tondo(Math.max(4.2, Math.sqrt(tot / 1.45))), ln = notte.length ? tondo(S(notte) / (H - (corridoio ? c : 0))) : 0, lg = tondo(sg / H), x1 = lg;
    let y = 0; giorno.forEach((v, i) => { const h = i === giorno.length - 1 ? H - y : tondo((lordo.get(v)! / sg) * H); stanze.push({ nome: v.nome, o: [0, y], l: lg, h }); y += h; });
    if (notte.length) {
      const hs = corridoio ? tondo((H - c) * (S(file[0]) / S(notte))) : H; let sotto = 0;
      for (const [k, f] of file.entries()) { let x = x1; const h = k ? H - hs - c : hs, y0 = k ? hs + c : 0; f.forEach((v, i) => { const l = i === f.length - 1 ? x1 + ln - x : tondo((lordo.get(v)! / S(f)) * ln); stanze.push({ nome: v.nome, o: [x, y0], l, h }); x += l; }); if (!k) sotto = h; }
      if (corridoio) stanze.push({ nome: passo?.nome ?? 'Disimpegno', o: [x1, sotto], l: ln, h: c });
    }
    e = { stanze, porte, finestre, L: lg + ln, H };
    const mette = (s: Stanza) => {
      // Finestra sul lato esterno più lungo.
      const lati = [[s.o[1] === 0, s.l, [s.o[0] + s.l / 2, 0]], [vicino(s.o[1] + s.h, H), s.l, [s.o[0] + s.l / 2, H]], [s.o[0] === 0, s.h, [0, s.o[1] + s.h / 2]], [vicino(s.o[0] + s.l, lg + ln), s.h, [lg + ln, s.o[1] + s.h / 2]]].filter((x) => x[0]).sort((a, b) => (b[1] as number) - (a[1] as number)) as [boolean, number, Punto][];
      const l = lati[0]; if (l) finestre.push({ o: l[2], l: BAGNO.test(s.nome) ? 0.7 : Math.min(tondo(l[1] * 0.45), s.l * s.h > 16 ? 1.8 : 1.2) });
    };
    const primo = stanze[0], pas = corridoio ? stanze.at(-1)! : null; stanze.filter((s) => s !== pas).forEach(mette);
    // Ingresso nella prima stanza del giorno, accanto alla finestra se dividono lo stesso lato.
    const fin = finestre[0].o; porte.push(fin[1] === 0 ? { o: [0, primo.h / 2], l: 0.9, verso: [1, primo.h / 2] } : { o: [Math.min(lg - 0.8, Math.max(0.8, lg / 2)), 0], l: 0.9, verso: [lg / 2, 1] });
    for (let i = 1; i < giorno.length; i++) { const s = stanze[i]; porte.push({ o: [s.o[0] + Math.min(s.l - 0.7, s.l * 0.7), s.o[1]], l: 0.8, verso: [s.o[0] + s.l / 2, s.o[1] + 1] }); }
    if (pas) {
      porte.push({ o: [pas.o[0], pas.o[1] + c / 2], l: 0.8, verso: [pas.o[0] - 1, pas.o[1] + c / 2] });
      for (const s of stanze.slice(giorno.length, -1)) { const giu = s.o[1] < pas.o[1], yy = giu ? s.o[1] + s.h : s.o[1]; porte.push({ o: [s.o[0] + Math.min(0.75, s.l / 2), yy], l: Math.min(BAGNO.test(s.nome) ? 0.7 : 0.8, s.l - 0.3), verso: [s.o[0] + s.l / 2, s.o[1] + s.h / 2] }); }
    } else if (notte.length) { const s = stanze.at(-1)!; porte.push({ o: [s.o[0], Math.min(primo.h - 0.7, primo.h / 2)], l: 0.8, verso: [s.o[0] + 1, primo.h / 2] }); }
    let peggio = 0; for (const v of altre) { const s = stanze.find((x) => x.nome === v.nome && Math.abs(x.l * x.h - lordo.get(v)!) < lordo.get(v)!)!; if (!s) continue; const fl = Number(s.o[0] === 0) + Number(vicino(s.o[0] + s.l, lg + ln)), fh = Number(s.o[1] === 0) + Number(vicino(s.o[1] + s.h, H)), r = v.mq / netto(s.l, s.h, fl, fh); peggio = Math.max(peggio, Math.abs(r - 1)); lordo.set(v, lordo.get(v)! * Math.min(1.3, Math.max(0.77, r))); }
    if (peggio < 0.03) break;
  }
  return e;
}
