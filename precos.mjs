// EVMag · Preços de carregamento
// Junta os preços de cada tomada (ficheiro DATEX II de estado da MOBI.E) à localização, operador,
// potência e estado de cada tomada (nap.json do Mobi.Data) e publica precos.json para o mapa de preços
// e o planeador de viagem do EVMag.
//
// - Os preços (ficheiro de cerca de 38 MB) são lidos no máximo uma vez por hora e guardados no ramo dados
//   (precos-tarifas.json). O estado das tomadas é lido em todas as recolhas, para o planeador evitar avarias.
// - Se alguma leitura falhar, publica-se o último precos.json guardado: a ferramenta nunca fica sem dados.
//
// Uso: node precos.mjs --estado estado --saida site

import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? a.concat([[v.slice(2), arr[i + 1]]]) : a), []));
const DIR_ESTADO = args.estado || 'estado';
const DIR_SAIDA = args.saida || 'site';
const NAP = 'https://data.mobie.pt/data/nap.json';
const DATEX = 'https://pgm.mobie.pt/integration/nap/evActualStatus';
const UA = { 'User-Agent': 'EVMag-precos/1.0 (+https://evmag.pt)', 'Cache-Control': 'no-cache', Pragma: 'no-cache' };
const F_TARIFAS = path.join(DIR_ESTADO, 'precos-tarifas.json');
const F_ULTIMO = path.join(DIR_ESTADO, 'precos.json');
const F_SAIDA = path.join(DIR_SAIDA, 'precos.json');
const IDADE_MAX_TARIFAS_MIN = 55;

const lerJSON = (f, def) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return def; } };
const escrever = (f, texto) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, texto); };

async function obter(url, tentativas = 3) {
  let erro;
  for (let i = 0; i < tentativas; i++) {
    try {
      const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { headers: UA, signal: AbortSignal.timeout(180000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) { erro = e; await new Promise((res) => setTimeout(res, 10000)); }
  }
  throw erro;
}

// ---------- tarifas (DATEX II) ----------
const CURTO = { pricePerDeliveryUnit: 'k', pricePerChargingTime: 'm', flatRate: 's', other: 'o' };
function lerTarifas(xml) {
  const pub = (xml.match(/<publicationTime>([^<]+)/) || [])[1] || null;
  const dict = [], di = new Map(), mapa = {};
  const blocos = xml.split('<ns3:refillPointStatus');
  for (let b = 1; b < blocos.length; b++) {
    const bl = blocos[b];
    const id = (bl.match(/id="([^"]+)"/) || [])[1];
    if (!id) continue;
    const partes = [];
    for (const m of bl.matchAll(/<ns3:electricEnergyMixOverride[\s\S]*?<\/ns3:electricEnergyMixOverride>/g)) {
      const pol = (m[0].match(/<ns3:pricingPolicy>([^<]+)/) || [])[1];
      const val = (m[0].match(/<ns3:minimumDeliveryFee>([^<]+)/) || [])[1];
      if (pol && val != null) partes.push((CURTO[pol] || 'o') + val);
    }
    const k = partes.join(';');
    if (!di.has(k)) { di.set(k, dict.length); dict.push(k); }
    if (!(id in mapa)) mapa[id] = di.get(k); // códigos repetidos: fica o primeiro
  }
  // [€/kWh, €/min, €/sessão, outra componente, tem preço]
  const tar = dict.map((t) => {
    const v = { k: 0, m: 0, s: 0, o: 0 }; let tem = 0;
    for (const p of t.split(';')) { const m = p.match(/^([kmso])([\d.]+)/); if (m) { v[m[1]] += +m[2]; tem = 1; } }
    return [v.k, v.m, v.s, v.o, tem];
  });
  if (Object.keys(mapa).length < 5000) throw new Error('ficheiro de preços incompleto: ' + Object.keys(mapa).length + ' tomadas');
  return { pub, recolhidoEm: new Date().toISOString(), tar, mapa };
}

// ---------- montar precos.json ----------
const FICHA = { Mennekes: 0, CCS: 1, CHAdeMO: 2, Industrial: 3 };
const EST = { available: 0, charging: 1, reserved: 1, outOfOrder: 2, inoperative: 2, unknown: 3, blocked: 4 };
const r5 = (x) => Math.round(x * 1e5) / 1e5;
function montar(nap, T) {
  const ops = [], opi = new Map(), mun = [], mi = new Map(), postos = new Map();
  let semPreco = 0;
  for (const r of nap.rows) {
    if (r.lat == null || r.lng == null) continue;
    const ti = T.mapa[r.t];
    if (ti === undefined) { semPreco++; continue; }
    const o = r.o || '?', m = r.m || '';
    if (!opi.has(o)) { opi.set(o, ops.length); ops.push(o); }
    if (!mi.has(m)) { mi.set(m, mun.length); mun.push(m); }
    if (!postos.has(r.p)) postos.set(r.p, [r5(r.lat), r5(r.lng), opi.get(o), mi.get(m), r.p, []]);
    postos.get(r.p)[5].push([FICHA[r.c] ?? 4, Math.round((r.kw || 0) * 10) / 10, ti, EST[r.s] ?? 3]);
  }
  return {
    fonte: 'Preços: ficheiro de estado DATEX II da MOBI.E (Ponto de Acesso Nacional). Rede: nap.json do portal Mobi.Data.',
    campos: { tar: '[€/kWh, €/min, €/sessão, outra componente, tem preço]', p: '[lat, lng, operador, concelho, posto, [[ficha 0 Tipo 2 · 1 CCS · 2 CHAdeMO · 3 Industrial · 4 outra, kW, tarifa, estado 0 disponível · 1 a carregar · 2 avariada · 3 sem informação · 4 bloqueada]]]' },
    pub: T.pub, precosLidosEm: T.recolhidoEm, nap: nap.generatedAt || null, verificadoEm: new Date().toISOString(),
    tomadasSemPreco: semPreco,
    tar: T.tar, ops, mun, p: [...postos.values()],
  };
}

// código do planeador, servido junto com os dados (o WordPress altera JavaScript colado nas páginas)
try { fs.mkdirSync(DIR_SAIDA, { recursive: true }); for (const f of fs.readdirSync(new URL('.', import.meta.url))) { if (/^planeador(-v\d+)?\.js$|^mapa-precos\.html$|^costa\.json$/.test(f)) fs.copyFileSync(new URL('./' + f, import.meta.url), path.join(DIR_SAIDA, f)); } } catch (e) { console.error('planeador:', e.message); }

// ---------- correr ----------
try {
  let T = lerJSON(F_TARIFAS, null);
  const idade = T ? (Date.now() - new Date(T.recolhidoEm).getTime()) / 60000 : Infinity;
  if (!T || idade > IDADE_MAX_TARIFAS_MIN || args.forcar) {
    try { T = lerTarifas(await obter(DATEX)); escrever(F_TARIFAS, JSON.stringify(T)); }
    catch (e) { if (!T) throw e; console.log(JSON.stringify({ aviso: 'preços não atualizados, uso os anteriores', erro: String(e.message || e) })); }
  }
  const nap = JSON.parse(await obter(NAP));
  if (!Array.isArray(nap.rows) || nap.rows.length < 1000) throw new Error('nap.json incompleto');
  const dados = montar(nap, T);
  const texto = JSON.stringify(dados);
  escrever(F_ULTIMO, texto);
  escrever(F_SAIDA, texto);
  console.log(JSON.stringify({ precos: 'ok', pub: dados.pub, postos: dados.p.length, tarifas: dados.tar.length, semPreco: dados.tomadasSemPreco, kb: Math.round(texto.length / 1024) }));
} catch (e) {
  console.log(JSON.stringify({ precos: 'falhou', erro: String(e.message || e) }));
  if (fs.existsSync(F_ULTIMO)) { fs.mkdirSync(DIR_SAIDA, { recursive: true }); fs.copyFileSync(F_ULTIMO, F_SAIDA); console.log('publicado o último precos.json guardado'); }
}
