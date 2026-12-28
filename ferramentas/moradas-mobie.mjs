// Moradas dos postos para o mapa de preços: as oficiais, do stations.json do Mobi.Data (campo address);
// onde faltarem, as aproximadas do OpenStreetMap (ramo moradas), marcadas com "~" no início.
// Uso: node ferramentas/moradas-mobie.mjs site/precos.json site/moradas.json
import fs from 'node:fs';
const [fPrecos, fSaida] = process.argv.slice(2);
const UA = { 'User-Agent': 'EVMag (evmag.pt) recolha de dados abertos' };
const minus = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'em', 'na', 'no', 'à', 'ao']);
function arruma(s) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const letras = s.replace(/[^A-Za-zÀ-ÿ]/g, '');
  if (letras && letras === letras.toUpperCase() && letras.length > 3) { // tudo em maiúsculas: passa a minúsculas com iniciais
    s = s.toLowerCase().split(' ').map((w, i) => (i > 0 && minus.has(w)) ? w : w.replace(/^(\(?)(\p{L})/u, (m, a, b) => a + b.toUpperCase())).join(' ');
    s = s.replace(/\b(Km|N|En|Ic|Ip|A)(\d)/g, (m, a, b) => a.toUpperCase() + b).replace(/\b(Es|En|Ic|Ip)\b/g, m => m.toUpperCase());
  }
  return s;
}
const P = JSON.parse(fs.readFileSync(fPrecos, 'utf8'));
const S = (await (await fetch('https://data.mobie.pt/data/stations.json?t=' + Date.now(), { headers: UA })).json()).stations;
const k = new Map();
for (const x of S) { if (x.address) { k.set(x.partyId + '-' + x.code, x.address); if (!k.has(x.code)) k.set(x.code, x.address); } }
let osm = {};
try { osm = await (await fetch('https://raw.githubusercontent.com/jormontez-bit/evmag-fiabilidade/moradas/moradas.json', { headers: UA })).json(); } catch (_) {}
const out = {}; let of = 0, ap = 0;
for (const p of P.p) {
  const id = p[4], a = k.get(id) || k.get(id.replace(/^[A-Z]+-(MOBI-)?/, ''));
  if (a && arruma(a)) { out[id] = arruma(a); of++; }
  else if (osm[id]) { out[id] = '~' + osm[id]; ap++; }
}
fs.writeFileSync(fSaida, JSON.stringify(out));
console.log('moradas: oficiais', of, 'aproximadas', ap, 'de', P.p.length);
