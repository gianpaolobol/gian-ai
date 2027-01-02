// [Codex] Solo misure aggregate dal processo, mai testo o identificativi utente.
import {stima, type Contesto} from './apprendimento';
import {DELICATI} from './argomenti';
import {FORNITORI, type Modello} from './modelli';

type Misura = {ora:number; ms:number; valida:boolean};
const ammissibile = (x:Contesto) => !x.delicato && !DELICATI.has(x.argomento);
export class TempiRecenti {
  private misure = new Map<string,Misura[]>();
  private recenti(chiave:string, ora:number) {
    return (this.misure.get(chiave) ?? []).filter(m => ora >= m.ora && ora-m.ora < 900_000);
  }
  registra(m:Modello,x:Contesto,ms:number,valida:boolean,ora=Date.now()) {
    if (!ammissibile(x) || !Number.isFinite(ms) || ms < 0) return;
    const k=x.argomento+'/'+m.id;
    this.misure.set(k,[...this.recenti(k,ora).slice(-11),{ora,ms,valida}]);
  }
  ordina(lista:Modello[],x:Contesto,ora=Date.now()) {
    if (!ammissibile(x) || lista.length < 2) return lista;
    const profilo = (m:Modello) => {
      const dati=this.recenti(x.argomento+'/'+m.id,ora);
      const tempi=dati.filter(d=>d.valida).map(d=>d.ms).sort((a,b)=>a-b);
      const i=Math.floor(tempi.length/2);
      return {
        affidabile: dati.length===tempi.length,
        ms: tempi.length < 3 ? null : (tempi[i]+tempi[Math.floor((tempi.length-1)/2)])/2,
        qualita: stima(m,x.argomento,x.classifica).media,
      };
    };
    const primo=lista[0], base=profilo(primo);
    if (base.ms===null) return lista;
    let scelto=primo, migliore=base.ms;
    for (const m of lista.slice(1)) {
      if (m.lento || FORNITORI[m.fornitore].usaDati !== FORNITORI[primo.fornitore].usaDati) continue;
      const p=profilo(m);
      if (!p.affidabile || p.ms===null || p.ms>=migliore || p.qualita<base.qualita ||
          base.ms-p.ms<500 || base.ms<1.3*p.ms) continue;
      scelto=m; migliore=p.ms;
    }
    return scelto===primo ? lista : [scelto,...lista.filter(m=>m!==scelto)];
  }
}
export const tempiRecenti = new TempiRecenti();
