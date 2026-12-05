// EVMag · Fiabilidade da rede de carregamento
// Recolhedor: lê o Ponto de Acesso Nacional publicado no portal Mobi.Data,
// atualiza o histórico de cada tomada e publica ficheiros JSON para a ferramenta.
//
// Uso:
//   node recolher.mjs --estado ./estado --saida ./site
//   node recolher.mjs --estado ./estado --saida ./site --ficheiro teste.json --agora 2026-12-05T12:00:00Z
//
// Sem dependências externas. Node 20 ou superior.

import fs from 'node:fs';
import path from 'node:path';

const FONTE = 'https://data.mobie.pt/data/nap.json';
const DIAS_JANELA = 30;          // janela de fiabilidade mostrada ao leitor
const DIAS_GUARDAR = 35;         // dias de histórico por tomada guardados no estado
const SERIE_PUBLICA_DIAS = 90;   // dias da série nacional publicada
const RAIO_CONCELHO_KM = 5;      // raio para estimar o concelho de tomadas sem concelho

// ---------- argumentos ----------
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1]]);
    return acc;
  }, [])
);
const DIR_ESTADO = args.estado || './estado';
const DIR_SAIDA = args.saida || './site';

// ---------- utilitários ----------
const lerJSON = (f, def) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return def; } };
const escrever = (f, obj) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(obj)); };
const diaLisboa = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(d);
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const r5 = (x) => Math.round(x * 1e5) / 1e5;

const CODIGO = { available: 'D', charging: 'C', outOfOrder: 'A', inoperative: 'I', blocked: 'B', unknown: 'U' };
const avariada = (c) => c === 'A' || c === 'I';
const conhecida = (c) => c !== 'U';
const TOMADA = { Mennekes: 'Tipo 2', CCS: 'CCS2', CHAdeMO: 'CHAdeMO', Industrial: 'Industrial' };
const ESCALAO = { slow: 'Lento', medium: 'Médio', fast: 'Rápido', ultraFast: 'Ultrarrápido' };
const ORDEM_ESCALAO = { Lento: 1, 'Médio': 2, 'Rápido': 3, 'Ultrarrápido': 4 };

function emPortugal(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  return (lat >= 36.8 && lat <= 42.2 && lng >= -9.6 && lng <= -6.1) ||   // continente
         (lat >= 32.3 && lat <= 33.2 && lng >= -17.4 && lng <= -16.2) || // Madeira
         (lat >= 36.8 && lat <= 39.8 && lng >= -31.4 && lng <= -24.9);   // Açores
}
function distKm(a, b, c, d) {
  const R = 6371, toR = Math.PI / 180;
  const dLat = (c - a) * toR, dLng = (d - b) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a * toR) * Math.cos(c * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ---------- 1. ler a fonte ----------
async function obterFonte() {
  if (args.ficheiro) return lerJSON(args.ficheiro);
  let ultimoErro;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(FONTE, { headers: { 'User-Agent': 'EVMag-fiabilidade/1.0 (+https://evmag.pt)' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (!Array.isArray(j.rows) || j.rows.length < 1000) throw new Error('resposta incompleta: ' + (j.rows || []).length + ' linhas');
      return j;
    } catch (e) { ultimoErro = e; await new Promise((res) => setTimeout(res, 15000)); }
  }
  throw ultimoErro;
}

const fonte = await obterFonte();
const agora = args.agora ? new Date(args.agora) : new Date();
const geradoEm = fonte.generatedAt || agora.toISOString();
const hoje = diaLisboa(new Date(geradoEm));

// ---------- 2. estado anterior ----------
const VERSAO = 2; // mudar quando a chave das tomadas mudar: o histórico recomeça
const fEstado = path.join(DIR_ESTADO, 'estado.json');
let estado = lerJSON(fEstado, null);
if (!estado || estado.v !== VERSAO) {
  estado = { v: VERSAO, primeiraLeitura: null, ultimaGeracao: null, tomadas: {} };
  fs.rmSync(path.join(DIR_ESTADO, 'dias'), { recursive: true, force: true });
  fs.rmSync(path.join(DIR_ESTADO, 'serie.json'), { force: true });
}
fs.mkdirSync(path.join(DIR_ESTADO, 'dias'), { recursive: true });
const leituraRepetida = estado.ultimaGeracao === geradoEm;
if (!estado.primeiraLeitura) estado.primeiraLeitura = geradoEm;

// ---------- 3. normalizar linhas ----------
// Cada linha da fonte é uma tomada. O painel oficial conta códigos de tomada distintos e
// fica abaixo do real: há operadores com códigos genéricos iguais ("3", "19") em postos
// diferentes, e pontos com duas fichas (CCS e CHAdeMO) com o mesmo código.
// Aqui a chave é posto + código + tipo de ficha.
const vistos = new Map();
const codigos = new Set();
const tomadas = [];
let codigosPartilhados = 0;
for (const r of fonte.rows) {
  if (codigos.has(r.t)) codigosPartilhados++; else codigos.add(r.t);
  let chave = r.p + '|' + r.t + '|' + (r.c || '');
  const n = (vistos.get(chave) || 0) + 1; vistos.set(chave, n);
  if (n > 1) chave += '#' + n;
  tomadas.push({
    chave, p: r.p, t: r.t,
    cod: CODIGO[r.s] || 'U',
    tipo: TOMADA[r.c] || 'Outra',
    esc: ESCALAO[r.k] || null,
    kw: typeof r.kw === 'number' ? r.kw : null,
    o: r.o || 'Desconhecido',
    m: r.m || null, z: r.z || null,
    lat: r.lat, lng: r.lng,
    coordOK: emPortugal(r.lat, r.lng),
    est: false,
  });
}

// concelho estimado para tomadas sem concelho mas com coordenadas em Portugal
const comConcelho = tomadas.filter((x) => x.m && x.coordOK);
const qualidade = { tomadasComCodigoPartilhado: codigosPartilhados, semConcelho: 0, concelhoEstimado: 0, semLocalizacaoValida: 0, coordenadasForaDePortugal: 0 };
for (const x of tomadas) {
  if (!x.coordOK) qualidade.coordenadasForaDePortugal++;
  if (x.m) continue;
  qualidade.semConcelho++;
  if (!x.coordOK) { qualidade.semLocalizacaoValida++; continue; }
  let melhor = null, dMin = Infinity;
  for (const y of comConcelho) {
    if (Math.abs(y.lat - x.lat) > 0.1 || Math.abs(y.lng - x.lng) > 0.12) continue;
    const d = distKm(x.lat, x.lng, y.lat, y.lng);
    if (d < dMin) { dMin = d; melhor = y; }
  }
  if (melhor && dMin <= RAIO_CONCELHO_KM) { x.m = melhor.m; x.z = melhor.z; x.est = true; qualidade.concelhoEstimado++; }
  else qualidade.semLocalizacaoValida++;
}

// ---------- 4. atualizar estado (desde quando cada tomada está como está) ----------
const novoEstado = {};
for (const x of tomadas) {
  const ant = estado.tomadas[x.chave];
  let desde;
  if (ant && ant[0] === x.cod) desde = ant[1];
  else if (ant) desde = geradoEm;                          // mudou de estado nesta leitura
  else desde = estado.ultimaGeracao ? geradoEm : null;     // tomada nova (null = antes do início do histórico)
  novoEstado[x.chave] = [x.cod, desde];
  x.desde = desde;
}
estado.tomadas = novoEstado;

// ---------- 5. acumular o dia (por tomada) ----------
const fDia = path.join(DIR_ESTADO, 'dias', hoje + '.json');
const dia = lerJSON(fDia, { dia: hoje, leituras: 0, t: {} });
const serie = lerJSON(path.join(DIR_ESTADO, 'serie.json'), []);
const nac = { tomadas: tomadas.length, D: 0, C: 0, A: 0, I: 0, B: 0, U: 0 };
for (const x of tomadas) nac[x.cod]++;

if (!leituraRepetida) {
  dia.leituras++;
  for (const x of tomadas) {
    const v = dia.t[x.chave] || (dia.t[x.chave] = [0, 0, 0]); // [leituras, avariada, desconhecida]
    v[0]++;
    if (avariada(x.cod)) v[1]++;
    if (!conhecida(x.cod)) v[2]++;
  }
  serie.push([geradoEm, nac.tomadas, nac.D, nac.C, nac.A + nac.I, nac.U, nac.B]);
  escrever(fDia, dia);
  escrever(path.join(DIR_ESTADO, 'serie.json'), serie);
}
estado.ultimaGeracao = geradoEm;
escrever(fEstado, estado);

// apagar dias antigos do histórico por tomada
const dirDias = path.join(DIR_ESTADO, 'dias');
const ficheirosDias = fs.readdirSync(dirDias).filter((f) => f.endsWith('.json')).sort();
const limiteGuardar = diaLisboa(new Date(new Date(geradoEm).getTime() - DIAS_GUARDAR * 864e5));
for (const f of ficheirosDias) if (f.slice(0, 10) < limiteGuardar) fs.unlinkSync(path.join(dirDias, f));

// ---------- 6. somar a janela de 30 dias ----------
const limiteJanela = diaLisboa(new Date(new Date(geradoEm).getTime() - (DIAS_JANELA - 1) * 864e5));
const diasJanela = fs.readdirSync(dirDias).filter((f) => f.endsWith('.json') && f.slice(0, 10) >= limiteJanela).sort();
const janela = {}; // chave -> [leituras, avariada, desconhecida]
let leiturasJanela = 0;
for (const f of diasJanela) {
  const d = lerJSON(path.join(dirDias, f), { leituras: 0, t: {} });
  leiturasJanela += d.leituras;
  for (const [k, v] of Object.entries(d.t)) {
    const a = janela[k] || (janela[k] = [0, 0, 0]);
    a[0] += v[0]; a[1] += v[1]; a[2] += v[2];
  }
}

// agregador genérico: agora + janela
function novoAgg() { return { t: 0, a: 0, u: 0, jl: 0, ja: 0, ju: 0 }; }
function somar(g, x) {
  g.t++; if (avariada(x.cod)) g.a++; if (!conhecida(x.cod)) g.u++;
  const j = janela[x.chave]; if (j) { g.jl += j[0]; g.ja += j[1]; g.ju += j[2]; }
}
function fecharAgg(g) {
  return {
    tomadas: g.t, avariadas: g.a, semInfo: g.u,
    // agregados: sobre o total de tomadas, como o painel oficial e o artigo de novembro de 2026
    pctAgora: pct(g.a, g.t),
    pct30: pct(g.ja, g.jl),
    semInfo30: pct(g.ju, g.jl),
  };
}

// ---------- 7. postos ----------
const postos = new Map();
for (const x of tomadas) {
  let p = postos.get(x.p);
  if (!p) {
    p = { id: x.p, o: x.o, m: x.m, z: x.z, lat: x.lat, lng: x.lng, coordOK: x.coordOK, est: x.est, tom: [] };
    postos.set(x.p, p);
  }
  p.tom.push(x);
}
function resumoPosto(p) {
  const g = novoAgg(); for (const x of p.tom) somar(g, x);
  const conhecidas = p.tom.filter((x) => conhecida(x.cod));
  const todasAvariadas = conhecidas.length > 0 && conhecidas.length === p.tom.length && p.tom.every((x) => avariada(x.cod));
  let paradoDesde = null, paradoDesdeInicio = false;
  if (todasAvariadas) {
    const ds = p.tom.map((x) => x.desde);
    if (ds.some((d) => d === null)) { paradoDesdeInicio = true; paradoDesde = estado.primeiraLeitura; }
    else paradoDesde = ds.sort().slice(-1)[0];
  }
  const esc = p.tom.map((x) => x.esc).filter(Boolean).sort((a, b) => ORDEM_ESCALAO[b] - ORDEM_ESCALAO[a])[0] || null;
  const kwMax = Math.max(0, ...p.tom.map((x) => x.kw || 0)) || null;
  return {
    id: p.id, o: p.o, lat: r5(p.lat), lng: r5(p.lng), est: p.est || undefined,
    esc, kw: kwMax,
    tom: p.tom.map((x) => {
      const j = janela[x.chave];
      return [x.t, x.tipo, x.kw, x.cod, x.desde, j ? pct(j[1], j[0] - j[2]) : null, j ? j[0] : 0];
    }),
    f: { leituras: g.jl, pct30: pct(g.ja, g.jl - g.ju), semInfo30: pct(g.ju, g.jl) },
    parado: todasAvariadas || undefined,
    paradoDesde: paradoDesde || undefined,
    paradoDesdeInicio: paradoDesdeInicio || undefined,
  };
}

// ---------- 8. publicar ----------
fs.rmSync(DIR_SAIDA, { recursive: true, force: true });
fs.mkdirSync(path.join(DIR_SAIDA, 'concelho'), { recursive: true });

const porConcelho = new Map();
for (const p of postos.values()) {
  if (!p.m || !p.coordOK) continue;
  const k = p.m;
  if (!porConcelho.has(k)) porConcelho.set(k, []);
  porConcelho.get(k).push(p);
}

const listaConcelhos = [];
const parados = [];
for (const [nome, lista] of porConcelho) {
  const g = novoAgg(), g2 = novoAgg(), gc = novoAgg();
  let nParados = 0;
  const postosPub = lista.map((p) => {
    for (const x of p.tom) { somar(g, x); if (x.tipo === 'Tipo 2') somar(g2, x); if (x.tipo === 'CCS2') somar(gc, x); }
    const r = resumoPosto(p);
    if (r.parado) { nParados++; parados.push({ id: r.id, o: r.o, m: nome, s: slug(nome), esc: r.esc, kw: r.kw, desde: r.paradoDesde, desdeInicio: r.paradoDesdeInicio || false }); }
    return r;
  }).sort((a, b) => (ORDEM_ESCALAO[b.esc] || 0) - (ORDEM_ESCALAO[a.esc] || 0) || a.o.localeCompare(b.o, 'pt'));
  const s = slug(nome);
  const z = lista.find((p) => p.z)?.z || null;
  escrever(path.join(DIR_SAIDA, 'concelho', s + '.json'), {
    nome, slug: s, regiao: z, atualizado: geradoEm,
    total: fecharAgg(g), tipo2: fecharAgg(g2), ccs2: fecharAgg(gc),
    postos: postosPub,
  });
  const lat = r5(lista.reduce((a, p) => a + p.lat, 0) / lista.length);
  const lng = r5(lista.reduce((a, p) => a + p.lng, 0) / lista.length);
  listaConcelhos.push({ n: nome, s, z, lat, lng, p: lista.length, pp: nParados, ...compacto(fecharAgg(g)), t2: g2.t, c2: gc.t });
}
listaConcelhos.sort((a, b) => a.n.localeCompare(b.n, 'pt'));
function compacto(f) { return { t: f.tomadas, a: f.avariadas, u: f.semInfo, pa: f.pctAgora, p30: f.pct30 }; }

// nacional, por tipo de tomada, por operador
const gN = novoAgg(), gT2 = novoAgg(), gC2 = novoAgg();
const gOp = new Map();
for (const x of tomadas) {
  somar(gN, x);
  if (x.tipo === 'Tipo 2') somar(gT2, x);
  if (x.tipo === 'CCS2') somar(gC2, x);
  if (!gOp.has(x.o)) gOp.set(x.o, novoAgg());
  somar(gOp.get(x.o), x);
}
const operadores = [...gOp].map(([n, g]) => ({ n, ...compacto(fecharAgg(g)) })).sort((a, b) => b.t - a.t);

let postosParados = 0; for (const p of postos.values()) if (resumoPosto(p).parado) postosParados++;
parados.sort((a, b) => (a.desde || '').localeCompare(b.desde || ''));

const diasComDados = fs.readdirSync(dirDias).filter((f) => f.endsWith('.json')).length;
const resumo = {
  fonte: 'Ponto de Acesso Nacional, publicado no portal Mobi.Data (data.mobie.pt)',
  atualizado: geradoEm,
  historico: { desde: estado.primeiraLeitura, diasNaJanela: diasJanela.length, leiturasNaJanela: leiturasJanela, diasGuardados: diasComDados, janelaDias: DIAS_JANELA },
  nacional: {
    postos: postos.size, postosParados,
    disponiveis: nac.D, aCarregar: nac.C, bloqueadas: nac.B,
    ...fecharAgg(gN),
  },
  tipo2: fecharAgg(gT2),
  ccs2: fecharAgg(gC2),
  operadores,
  concelhos: listaConcelhos,
  paradosHaMaisTempo: parados.slice(0, 30),
  qualidade,
};
escrever(path.join(DIR_SAIDA, 'resumo.json'), resumo);

const limiteSerie = new Date(new Date(geradoEm).getTime() - SERIE_PUBLICA_DIAS * 864e5).toISOString();
escrever(path.join(DIR_SAIDA, 'serie.json'), {
  campos: ['geradoEm', 'tomadas', 'disponiveis', 'aCarregar', 'avariadas', 'semInfo', 'bloqueadas'],
  linhas: serie.filter((l) => l[0] >= limiteSerie),
});
fs.writeFileSync(path.join(DIR_SAIDA, 'index.html'),
  '<!doctype html><meta charset="utf-8"><title>EVMag · dados de fiabilidade</title><p>Dados para a ferramenta de fiabilidade do <a href="https://evmag.pt">EVMag</a>. Atualizado: ' + geradoEm + '</p>');

console.log(JSON.stringify({
  geradoEm, repetida: leituraRepetida, tomadas: tomadas.length, postos: postos.size,
  concelhos: listaConcelhos.length, avariadasAgora: nac.A + nac.I, semInfo: nac.U,
  diasNaJanela: diasJanela.length, qualidade,
}));
