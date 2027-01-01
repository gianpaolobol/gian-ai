// [Codex] Solo file locali di prove sintetiche. Nessuna chiamata ai fornitori.
import { randomInt } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { DOMANDE } from './domande.mjs';
import { VARIANTI } from './varianti.mjs';

function indicizza(righe) {
  if (!Array.isArray(righe) || !righe.length) throw Error('Campione vuoto');
  const indice = new Map();
  for (const r of righe) {
    if (typeof r?.id !== 'string' || !r.id.trim() || indice.has(r.id)) throw Error('Identificatore assente o duplicato');
    indice.set(r.id,r);
  }
  return indice;
}
export function prepara(esiti, campione, lato = () => randomInt(2)) {
  const indice = indicizza(esiti), schede = [], chiave = [];
  if (indice.size !== indicizza(campione).size) throw Error('Campione incompleto');
  for (const {id,d} of campione) {
    const e = indice.get(id);
    if (!Array.isArray(d) || !d.length || d.some(t => typeof t !== 'string' || !t.trim()) ||
        !e || JSON.stringify(e.d) !== JSON.stringify(d) || typeof e.confrontabile !== 'boolean' ||
        Object.keys(e.risposte ?? {}).sort().join(',') !== 'nuova,prima') throw Error('Coppia non valida ' + id);
    const {prima,nuova} = e.risposte;
    if (![prima,nuova].every(r => typeof r?.testo === 'string' && r.testo.trim() && typeof r.confrontabile === 'boolean') ||
        e.confrontabile !== (prima.confrontabile && nuova.confrontabile)) throw Error('Esito incoerente ' + id);
    for (const r of [prima,nuova]) {
      if (r.stato !== 200 || !Array.isArray(r.turni) || r.turni.length !== d.length ||
          !r.turni.every(t => t?.stato === 200 && t.completo === true && t.arresto === false && typeof t.degradato === 'boolean') ||
          r.confrontabile !== r.turni.every(t => !t.degradato)) throw Error('Campione interrotto o incoerente ' + id);
    }
    const inverti = Boolean(lato());
    schede.push({id,d,A:inverti ? nuova.testo : prima.testo,B:inverti ? prima.testo : nuova.testo});
    chiave.push({id,inverti,pulita:e.confrontabile});
  }
  return {schede,chiave};
}
export function valuta(chiave,voti) {
  const indice = indicizza(voti);
  if (indice.size !== indicizza(chiave).size) throw Error('Voti incompleti');
  const sintetizza = righe => {
    const s = {n:righe.length,prima:0,nuova:0,zeriPrima:0,zeriNuova:0};
    for (const {id,inverti,pulita} of righe) {
      const v = indice.get(id);
      if (typeof inverti !== 'boolean' || typeof pulita !== 'boolean' ||
          !v || ![0,1,2].includes(v.A) || ![0,1,2].includes(v.B)) throw Error('Voto o chiave non validi ' + id);
      const [a,b] = inverti ? [v.B,v.A] : [v.A,v.B];
      s.prima += a; s.nuova += b;
      if (!a) s.zeriPrima++;
      if (!b) s.zeriNuova++;
    }
    return s;
  };
  return {tutte:sintetizza(chiave),pulite:sintetizza(chiave.filter(r => r.pulita))};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [azione,a,b,dir] = process.argv.slice(2);
  const leggi = file => JSON.parse(readFileSync(file,'utf8'));
  if (azione === 'campione' && ['originali','varianti'].includes(a)) {
    console.log(JSON.stringify((a === 'originali' ? DOMANDE : VARIANTI).map(({id,d}) => ({id,d}))));
  } else if (azione === 'prepara' && dir) {
    const {schede,chiave} = prepara(leggi(a),leggi(b));
    mkdirSync(dir,{mode:0o700});
    for (const [nome,righe] of Object.entries({schede,chiave}))
      writeFileSync(join(dir,nome+'.json'),JSON.stringify(righe,null,2),{flag:'wx',mode:0o600});
  } else if (azione === 'valuta') console.log(JSON.stringify(valuta(leggi(a),leggi(b))));
  else throw Error('Usa campione originali|varianti, prepara esiti campione cartella oppure valuta chiave voti');
}
