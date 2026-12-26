/**
 * Pezzi pronti, scritti da noi e provati: l'AI li richiama con le misure invece di inventare la geometria ogni volta.
 * Motivo: nella prova reale del 26/12/2026 le AI gratuite hanno sbagliato ingranaggi, ganci e scatole scritti da zero.
 * Tutti stanno su z=0, si stampano senza supporti e si possono combinare fra loro. Millimetri.
 */
export const LIBRERIA = `
module cubo_tondo(dim=[20,20,10], r=2) { linear_extrude(dim[2]) forma_tonda(dim[0], dim[1], r); }
module forma_tonda(x, y, r=2) { q = min(r, x/2-0.01, y/2-0.01); translate([q,q]) offset(r=q) square([x-2*q, y-2*q]); }
module foro_vite(d=4, h=10, testa=true) { translate([0,0,-1]) cylinder(d=d+0.4, h=h+2); if (testa) translate([0,0,h-d*0.55]) cylinder(d1=d+0.4, d2=d*2.1, h=d*0.55+0.01); if (testa) translate([0,0,h]) cylinder(d=d*2.1, h=1); }
module piastra(lunghezza=60, larghezza=30, spessore=4, r=3, vite=4, fori=[]) { difference() { cubo_tondo([lunghezza,larghezza,spessore], r); for (p = fori) translate([p[0],p[1],0]) foro_vite(vite, spessore); } }
module distanziale(esterno=10, interno=4, altezza=10) { difference() { cylinder(d=esterno, h=altezza); translate([0,0,-1]) cylinder(d=interno, h=altezza+2); } }

module targhetta(testo="GIAN", corpo=10, spessore=3, rilievo=1.2, foro=0, margine=5, r=4, viti=false) {
  sx = foro > 0 ? foro + margine*1.6 : viti ? 14 : margine; dx = viti ? 14 : margine;
  l = sx + larghezza_testo(testo, corpo) + dx; a = corpo + 2*margine;
  difference() { cubo_tondo([l, a, spessore], r); if (foro > 0) translate([foro/2+margine*0.8, a/2, -1]) cylinder(d=foro, h=spessore+2); if (viti) for (x = [7, l-7]) translate([x, a/2, 0]) foro_vite(3.5, spessore); }
  translate([sx, a/2, spessore-0.4]) linear_extrude(rilievo+0.4) text(testo, size=corpo, valign="center");
}
module portachiavi(testo="GIAN", corpo=10, spessore=3, rilievo=1.2, foro=5) { targhetta(testo, corpo, spessore, rilievo, foro); }

function _inv(a) = tan(a) - a*PI/180;
module ingranaggio(denti=20, modulo=2, spessore=8, foro=5, diametro=undef, pressione=20, gioco=0.15) {
  assert(denti >= 8, "servono almeno 8 denti");
  m = is_undef(diametro) ? modulo : diametro/(denti+2); rp = m*denti/2; rb = rp*cos(pressione); ra = rp+m; rf = rp-1.25*m; r0 = max(rb, rf+0.01);
  assert(foro < 2*rf-3, "foro troppo grande per questo ingranaggio");
  meta = 90/denti - gioco/2/rp*180/PI;
  function semi(r) = meta + (_inv(pressione) - _inv(acos(min(1, rb/r))))*180/PI;
  raggi = [for (k=[0:7]) r0 + (ra-r0)*k/7];
  punti = [for (i=[0:denti-1]) let(c=i*360/denti) each concat([[rf*cos(c-semi(r0)), rf*sin(c-semi(r0))]], [for (r=raggi) [r*cos(c-semi(r)), r*sin(c-semi(r))]], [for (k=[7:-1:0]) let(r=raggi[k]) [r*cos(c+semi(r)), r*sin(c+semi(r))]], [[rf*cos(c+semi(r0)), rf*sin(c+semi(r0))]])];
  linear_extrude(spessore) difference() { polygon(punti); if (foro > 0) circle(d=foro+0.2); }
}

module scatola(lunghezza=80, larghezza=50, altezza=30, parete=2, r=3, coperchio=true, gioco=0.25, bordo=5) {
  difference() { cubo_tondo([lunghezza,larghezza,altezza], r); translate([parete,parete,parete]) cubo_tondo([lunghezza-2*parete, larghezza-2*parete, altezza], max(0.5,r-parete)); }
  if (coperchio) translate([0, larghezza+10, 0]) coperchio(lunghezza, larghezza, parete, r, gioco, bordo);
}
module coperchio(lunghezza=80, larghezza=50, parete=2, r=3, gioco=0.25, bordo=5) {
  s = parete+gioco; cubo_tondo([lunghezza,larghezza,parete], r);
  translate([s,s,parete-0.01]) difference() { cubo_tondo([lunghezza-2*s, larghezza-2*s, bordo], max(0.5,r-parete)); translate([1.6,1.6,-1]) cubo_tondo([lunghezza-2*s-3.2, larghezza-2*s-3.2, bordo+2], max(0.3,r-parete-1.6)); }
}

module _raccorda(r=3) { offset(r=1) offset(delta=-1) offset(r=-r) offset(delta=r) children(); }
module gancio(altezza=70, larghezza=20, spessore=5, sporgenza=40, punta=20, vite=4, viti=2) {
  assert(altezza >= punta+16+(viti > 1 ? 18 : 0), "gancio troppo basso per le viti: aumenta l'altezza");
  difference() {
    linear_extrude(larghezza) _raccorda(5) { square([spessore, altezza]); square([sporgenza, spessore+1]); translate([sporgenza-spessore, 0]) square([spessore, punta]); }
    for (k=[0:viti-1]) translate([0, altezza-9-k*18, larghezza/2]) rotate([0,90,0]) foro_vite(vite, spessore);
  }
}
module staffa(a=40, b=40, larghezza=20, spessore=4, vite=4) {
  difference() {
    linear_extrude(larghezza) _raccorda(4) { square([a, spessore]); square([spessore, b]); }
    for (x=[a*0.45, a-7]) translate([x, 0, larghezza/2]) rotate([-90,0,0]) foro_vite(vite, spessore);
    for (y=[b*0.45, b-7]) translate([0, y, larghezza/2]) rotate([0,90,0]) foro_vite(vite, spessore);
  }
}
module supporto_telefono(larghezza=70, altezza=90, angolo=65, spessore=5, fessura=13) {
  s = spessore/2; b = altezza*0.95; x0 = fessura+spessore*1.5;
  linear_extrude(larghezza) _raccorda(3) {
    hull() { translate([s,s]) circle(s); translate([b,s]) circle(s); }
    hull() { translate([s,s]) circle(s); translate([s,s+12]) circle(s); }
    hull() { translate([x0,s]) circle(s); translate([x0+altezza*cos(angolo), s+altezza*sin(angolo)]) circle(s); }
    hull() { translate([b,s]) circle(s); translate([x0+altezza*0.6*cos(angolo), s+altezza*0.6*sin(angolo)]) circle(s); }
  }
}
module vaso(altezza=120, base=60, bocca=80, lobi=8, onda=3, torsione=60, parete=1.6, fondo=2) {
  module giro(dentro) { linear_extrude(altezza, twist=torsione, slices=ceil(altezza/1.2), scale=bocca/base) offset(delta=-dentro) polygon([for (k=[0:179]) let(g=k*2, q=base/2-onda+onda*cos(g*lobi)) [q*cos(g), q*sin(g)]]); }
  difference() { giro(0); intersection() { giro(parete); translate([-500,-500,fondo]) cube([1000,1000,altezza*2]); } }
}
module manopola(diametro=30, altezza=16, foro=6, piatto=true, tacche=18) {
  difference() {
    linear_extrude(altezza) difference() { circle(d=diametro); for (k=[0:tacche-1]) rotate(k*360/tacche) translate([diametro/2+0.6,0]) circle(1.6, $fn=24); }
    translate([0,0,-1]) linear_extrude(altezza-2) difference() { circle(d=foro+0.25); if (piatto) translate([foro*0.25+0.1,-foro]) square([foro, 2*foro]); }
  }
}
`;
/** Come le legge l'AI: una riga per pezzo, con i valori di partenza. */
export const ELENCO = `piastra(lunghezza, larghezza, spessore, r, vite=4, fori=[[x,y],…])
targhetta(testo, corpo=10, spessore=3, rilievo=1.2, foro=0, viti=false)
portachiavi(testo, corpo=10, spessore=3, rilievo=1.2, foro=5)
ingranaggio(denti, modulo=2, spessore=8, foro=5) oppure con diametro= al posto di modulo
scatola(lunghezza, larghezza, altezza, parete=2, r=3, coperchio=true)
gancio(altezza=70, larghezza=20, spessore=5, sporgenza=40, punta=20, vite=4, viti=2) da parete
staffa(a=40, b=40, larghezza=20, spessore=4, vite=4) a L
supporto_telefono(larghezza=70, altezza=90, angolo=65, spessore=5, fessura=13)
vaso(altezza=120, base=60, bocca=80, lobi=8, onda=3, torsione=60, parete=1.6)
manopola(diametro=30, altezza=16, foro=6, piatto=true)
distanziale(esterno, interno, altezza)
cubo_tondo([x,y,z], r); foro_vite(d, h) da sottrarre; larghezza_testo(testo, corpo) dà i millimetri`;
