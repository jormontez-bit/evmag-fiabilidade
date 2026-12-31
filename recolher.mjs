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
import zlib from 'node:zlib';

const FONTE = 'https://data.mobie.pt/data/nap.json';
const DIAS_JANELA = 30;          // janela de fiabilidade mostrada ao leitor
const DIAS_GUARDAR = 40;         // dias de histórico guardados no repositório (o resto vai para o arquivo mensal)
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
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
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
  if (args.ficheiro) { const texto = fs.readFileSync(args.ficheiro, 'utf8'); return { j: JSON.parse(texto), texto }; }
  let ultimoErro;
  for (let i = 0; i < 3; i++) {
    try {
      // o portal (ou a rede de distribuição à frente dele) às vezes devolve uma versão antiga: pedir sem cache
      const r = await fetch(FONTE + '?t=' + Date.now(), { cache: 'no-store', headers: { 'User-Agent': 'EVMag-fiabilidade/1.0 (+https://evmag.pt)', 'Cache-Control': 'no-cache', Pragma: 'no-cache' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const texto = await r.text();
      const j = JSON.parse(texto);
      if (!Array.isArray(j.rows) || j.rows.length < 1000) throw new Error('resposta incompleta: ' + (j.rows || []).length + ' linhas');
      return { j, texto };
    } catch (e) { ultimoErro = e; await new Promise((res) => setTimeout(res, 15000)); }
  }
  throw ultimoErro;
}

let { j: fonte, texto: textoFonte } = await obterFonte();
// Se vier uma versão mais antiga do que a última registada, tentar de novo; se persistir, não fazer nada.
{
  const ultima = lerJSON(path.join(DIR_ESTADO, 'estado.json'), {}).ultimaGeracao;
  for (let i = 0; i < 3 && !args.ficheiro && ultima && fonte.generatedAt && fonte.generatedAt < ultima; i++) {
    await new Promise((res) => setTimeout(res, 20000));
    ({ j: fonte, texto: textoFonte } = await obterFonte());
  }
  if (ultima && fonte.generatedAt && fonte.generatedAt < ultima) {
    console.log(JSON.stringify({ ignorada: true, motivo: 'versão antiga da fonte', recebida: fonte.generatedAt, ultima }));
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'publicar=false\n');
    process.exit(0);
  }
}
const agora = args.agora ? new Date(args.agora) : new Date();
const geradoEm = fonte.generatedAt || agora.toISOString();
const hoje = diaLisboa(new Date(geradoEm));
const mes = hoje.slice(0, 7);

// ---------- 2. estado anterior ----------
const VERSAO = 4; // mudar quando o formato do histórico mudar: o histórico recomeça (4: recomeço depois da leitura antiga de 5/12/2026)
const fEstado = path.join(DIR_ESTADO, 'estado.json');
let estado = lerJSON(fEstado, null);
if (!estado || estado.v !== VERSAO) {
  estado = { v: VERSAO, primeiraLeitura: null, ultimaGeracao: null, tomadas: {}, postos: {} };
  for (const d of ['dias', 'originais']) fs.rmSync(path.join(DIR_ESTADO, d), { recursive: true, force: true });
  fs.rmSync(path.join(DIR_ESTADO, 'serie.json'), { force: true });
}
for (const d of ['dias', 'originais']) fs.mkdirSync(path.join(DIR_ESTADO, d), { recursive: true });
const leituraRepetida = estado.ultimaGeracao === geradoEm;
if (!estado.primeiraLeitura) estado.primeiraLeitura = geradoEm;
// minutos que esta leitura representa (intervalo desde a anterior, entre 0 e 60; 30 na primeira)
const minutosLeitura = estado.ultimaGeracao
  ? Math.max(0, Math.min(60, Math.round((new Date(geradoEm) - new Date(estado.ultimaGeracao)) / 60000)))
  : 30;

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

// ---------- 4. postos e estado de cada um ----------
const postos = new Map();
for (const x of tomadas) {
  let p = postos.get(x.p);
  if (!p) {
    p = { id: x.p, o: x.o, m: x.m, z: x.z, lat: x.lat, lng: x.lng, coordOK: x.coordOK, est: x.est, tom: [] };
    postos.set(x.p, p);
  }
  p.tom.push(x);
}
// O = sem avarias, P = parcialmente avariado, X = todas as tomadas avariadas, U = sem informação
function estadoPosto(p) {
  if (p.tom.every((x) => !conhecida(x.cod))) return 'U';
  const av = p.tom.filter((x) => avariada(x.cod)).length;
  if (av === 0) return 'O';
  return av === p.tom.length ? 'X' : 'P';
}

// ---------- 5. estado (desde quando) e episódios ----------
const antes = new Set(Object.keys(estado.tomadas));
let novas = 0;
const novoEstado = {};
for (const x of tomadas) {
  const ant = estado.tomadas[x.chave];
  let desde;
  if (ant && ant[0] === x.cod) desde = ant[1];
  else if (ant) desde = geradoEm;                          // mudou de estado nesta leitura
  else { desde = estado.ultimaGeracao ? geradoEm : null; novas++; } // nova (null = antes do início do histórico)
  // episódio de avaria: passou de um estado conhecido sem avaria para avariada
  x.ep = ant && conhecida(ant[0]) && !avariada(ant[0]) && avariada(x.cod) ? 1 : 0;
  novoEstado[x.chave] = [x.cod, desde];
  x.desde = desde;
  antes.delete(x.chave);
}
const desaparecidas = antes.size;
const totalAnterior = Object.keys(estado.tomadas).length;
estado.tomadas = novoEstado;
const novoEstadoPostos = {};
for (const p of postos.values()) {
  p.est0 = estadoPosto(p);
  const ant = estado.postos[p.id];
  p.ep = ant && (ant === 'O') && (p.est0 === 'P' || p.est0 === 'X') ? 1 : 0;
  novoEstadoPostos[p.id] = p.est0;
}
estado.postos = novoEstadoPostos;

// ---------- 6. acumular o dia ----------
// Os códigos das tomadas e dos postos ficam num dicionário mensal (dias/ids-AAAA-MM.json);
// o ficheiro de cada dia guarda só números, pela ordem do dicionário.
const dirDias = path.join(DIR_ESTADO, 'dias');
const fIds = (m) => path.join(dirDias, 'ids-' + m + '.json');
const dic = lerJSON(fIds(mes), { t: [], p: [] });
dic.pm = dic.pm || {}; // metadados dos postos no mês: [operador, concelho, região, kW máx., escalão, concelho estimado]
const idxT = new Map(dic.t.map((k, i) => [k, i]));
const idxP = new Map(dic.p.map((k, i) => [k, i]));
for (const x of tomadas) if (!idxT.has(x.chave)) { idxT.set(x.chave, dic.t.length); dic.t.push(x.chave); }
for (const p of postos.values()) if (!idxP.has(p.id)) { idxP.set(p.id, dic.p.length); dic.p.push(p.id); }
for (const p of postos.values()) {
  const esc = p.tom.map((x) => x.esc).filter(Boolean).sort((a, b) => ORDEM_ESCALAO[b] - ORDEM_ESCALAO[a])[0] || null;
  const kw = Math.max(0, ...p.tom.map((x) => x.kw || 0)) || null;
  dic.pm[p.id] = [p.o, p.coordOK ? p.m : null, p.z, kw, esc, p.est ? 1 : 0];
}

const fDia = path.join(dirDias, hoje + '.json');
const dia = lerJSON(fDia, { dia: hoje, leituras: 0, minutos: 0, t: [], p: [] });
const serie = lerJSON(path.join(DIR_ESTADO, 'serie.json'), []);
const nac = { tomadas: tomadas.length, D: 0, C: 0, A: 0, I: 0, B: 0, U: 0 };
for (const x of tomadas) nac[x.cod]++;

if (!leituraRepetida) {
  // cópia comprimida do ficheiro original, uma por dia (primeira leitura do dia)
  if (dia.leituras === 0) fs.writeFileSync(path.join(DIR_ESTADO, 'originais', hoje + '.json.gz'), zlib.gzipSync(textoFonte, { level: 9 }));
  dia.leituras++;
  dia.minutos += minutosLeitura;
  for (const x of tomadas) {
    const i = idxT.get(x.chave);
    const v = dia.t[i] || (dia.t[i] = [0, 0, 0, 0]); // [leituras, avariada, sem informação, episódios]
    v[0]++; if (avariada(x.cod)) v[1]++; if (!conhecida(x.cod)) v[2]++; v[3] += x.ep;
  }
  for (const p of postos.values()) {
    const i = idxP.get(p.id);
    // [leituras, com avaria, todo avariado, sem informação, episódios, minutos parcial, minutos parado]
    const v = dia.p[i] || (dia.p[i] = [0, 0, 0, 0, 0, 0, 0]);
    v[0]++;
    if (p.est0 === 'P' || p.est0 === 'X') v[1]++;
    if (p.est0 === 'X') { v[2]++; v[6] += minutosLeitura; }
    if (p.est0 === 'P') v[5] += minutosLeitura;
    if (p.est0 === 'U') v[3]++;
    v[4] += p.ep;
  }
  serie.push([geradoEm, nac.tomadas, nac.D, nac.C, nac.A + nac.I, nac.U, nac.B]);
  for (let i = 0; i < dia.t.length; i++) if (dia.t[i] === undefined) dia.t[i] = null;
  for (let i = 0; i < dia.p.length; i++) if (dia.p[i] === undefined) dia.p[i] = null;
  escrever(fIds(mes), dic);
  escrever(fDia, dia);
  escrever(path.join(DIR_ESTADO, 'serie.json'), serie);
  // uso por operador e ficha (uso/AAAA-MM.json), para comparar operadores ligados e não ligados à plataforma.
  // Somas por hora de Lisboa, porque o portal faz pausas de madrugada. Uma falha aqui nunca trava a recolha.
  try { acumularUso(); } catch (e) { console.log(JSON.stringify({ uso: 'falhou', erro: String(e && e.message || e) })); }
}
function acumularUso() {
  const f = path.join(DIR_ESTADO, 'uso', mes + '.json');
  const existe = fs.existsSync(f);
  const u = existe ? JSON.parse(fs.readFileSync(f, 'utf8')) : {
    mes, desde: geradoEm, ate: null, leituras: 0,
    campos: 'ops[operador][ficha][hora de Lisboa, 0 a 23] = [tomadas, a carregar, sem informação, avariadas], somas de todas as leituras dessa hora; h[hora] = número de leituras',
    h: new Array(24).fill(0), ops: {},
  };
  const hora = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', hourCycle: 'h23' }).format(new Date(geradoEm)));
  u.ate = geradoEm; u.leituras++; u.h[hora]++;
  for (const x of tomadas) {
    const o = u.ops[x.o] || (u.ops[x.o] = {});
    const t = o[x.tipo] || (o[x.tipo] = new Array(24).fill(null));
    const v = t[hora] || (t[hora] = [0, 0, 0, 0]);
    v[0]++; if (x.cod === 'C') v[1]++; if (!conhecida(x.cod)) v[2]++; if (avariada(x.cod)) v[3]++;
  }
  escrever(f, u);
}
estado.ultimaGeracao = geradoEm;
escrever(fEstado, estado);

// apagar dias antigos e dicionários sem dias
const limiteGuardar = diaLisboa(new Date(new Date(geradoEm).getTime() - DIAS_GUARDAR * 864e5));
for (const f of fs.readdirSync(dirDias)) if (/^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f.slice(0, 10) < limiteGuardar) fs.unlinkSync(path.join(dirDias, f));
const mesesComDias = new Set(fs.readdirSync(dirDias).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 7)));
for (const f of fs.readdirSync(dirDias)) { const m = f.match(/^ids-(\d{4}-\d{2})\.json$/); if (m && !mesesComDias.has(m[1]) && m[1] !== mes) fs.unlinkSync(path.join(dirDias, f)); }

// ---------- 7. somar a janela de 30 dias ----------
const diasCalendario = [];
for (let i = DIAS_JANELA - 1; i >= 0; i--) diasCalendario.push(diaLisboa(new Date(new Date(geradoEm).getTime() - i * 864e5)));
const janela = {};   // chave da tomada -> [leituras, avariada, sem informação, episódios]
const janelaP = {};  // posto -> [leituras, com avaria, todo avariado, sem informação, episódios, min parcial, min parado]
const faixa = {};    // posto -> códigos diários (o, p, x, u, -)
let leiturasJanela = 0, diasNaJanela = 0;
const cacheDic = {};
diasCalendario.forEach((d, iDia) => {
  const f = path.join(dirDias, d + '.json');
  if (!fs.existsSync(f)) return;
  const dd = lerJSON(f, null); if (!dd || !dd.leituras) return;
  diasNaJanela++; leiturasJanela += dd.leituras;
  const di = cacheDic[d.slice(0, 7)] || (cacheDic[d.slice(0, 7)] = lerJSON(fIds(d.slice(0, 7)), { t: [], p: [] }));
  dd.t.forEach((v, i) => {
    if (!v) return; const k = di.t[i]; if (!k) return;
    const a = janela[k] || (janela[k] = [0, 0, 0, 0]);
    a[0] += v[0]; a[1] += v[1]; a[2] += v[2]; a[3] += v[3];
  });
  dd.p.forEach((v, i) => {
    if (!v) return; const k = di.p[i]; if (!k) return;
    const a = janelaP[k] || (janelaP[k] = [0, 0, 0, 0, 0, 0, 0]);
    for (let n = 0; n < 7; n++) a[n] += v[n];
    const s = faixa[k] || (faixa[k] = new Array(DIAS_JANELA).fill('-'));
    const conhecidas = v[0] - v[3];
    s[iDia] = conhecidas <= 0 ? 'u' : v[2] / conhecidas >= 0.5 ? 'x' : v[1] > 0 ? 'p' : 'o';
  });
});

const qualidadeCodigos = { tomadasNovas: estado.primeiraLeitura === geradoEm ? 0 : novas, tomadasDesaparecidas: desaparecidas };
if (totalAnterior > 0 && (desaparecidas / totalAnterior > 0.03)) qualidadeCodigos.alerta = 'Mais de 3% das tomadas mudaram de código desde a leitura anterior: o histórico dessas tomadas recomeça.';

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
    // cobertura: parte das tomadas (ou das verificações) com estado comunicado pelo operador
    cobertura: pct(g.t - g.u, g.t),
    cobertura30: pct(g.jl - g.ju, g.jl),
  };
}

function fiabPosto(id, g) {
  const v = janelaP[id];
  const f = { leituras: g.jl, pct30: pct(g.ja, g.jl - g.ju), semInfo30: pct(g.ju, g.jl) };
  if (v) {
    const conhecidas = v[0] - v[3];
    f.disp30 = conhecidas > 0 ? pct(conhecidas - v[2], conhecidas) : null; // posto utilizável (pelo menos uma tomada sem avaria)
    f.episodios = v[4];
    f.horasParado = Math.round(v[6] / 6) / 10;   // estimadas
    f.horasParcial = Math.round(v[5] / 6) / 10;  // estimadas
    f.leiturasPosto = v[0];
  }
  if (faixa[id]) f.faixa = faixa[id].join('');
  return f;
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
    f: fiabPosto(p.id, g),
    parado: todasAvariadas || undefined,
    paradoDesde: paradoDesde || undefined,
    paradoDesdeInicio: paradoDesdeInicio || undefined,
  };
}

// ---------- 7b. fecho mensal ----------
// Agrega todos os dias de um mês. Meses fechados ficam em estado/meses/AAAA-MM.json para sempre (para artigos pontuais; não há página).
const RANK_MIN_TOMADAS = 150, RANK_MIN_COBERTURA = 90;
function agregarMes(m, provisorio) {
  const fic = fs.readdirSync(dirDias).filter((f) => f.startsWith(m + '-') && /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  if (!fic.length) return null;
  const di = lerJSON(fIds(m), null); if (!di) return null;
  const pm = di.pm || {};
  const novoG = () => ({ l: 0, a: 0, u: 0, k: new Set() });
  const nacG = novoG(), t2 = novoG(), c2 = novoG();
  const ops = new Map(), conc = new Map(), pst = new Map();
  let leituras = 0;
  const g = (map, k, extra) => { if (!map.has(k)) map.set(k, Object.assign(novoG(), extra || {})); return map.get(k); };
  const soma = (G, v, key) => { G.l += v[0]; G.a += v[1]; G.u += v[2]; G.k.add(key); };
  for (const f of fic) {
    const dd = lerJSON(path.join(dirDias, f), null); if (!dd) continue;
    leituras += dd.leituras;
    dd.t.forEach((v, i) => {
      if (!v) return; const key = di.t[i]; if (!key) return;
      const [p, , c] = key.split('|');
      const meta = pm[p] || [];
      soma(nacG, v, key);
      const tipo = TOMADA[(c || '').replace(/#\d+$/, '')];
      if (tipo === 'Tipo 2') soma(t2, v, key);
      if (tipo === 'CCS2') soma(c2, v, key);
      const o = g(ops, meta[0] || 'Desconhecido', { postos: new Set(), ep: 0, minX: 0 }); soma(o, v, key); o.postos.add(p);
      if (meta[1]) { const cc = g(conc, meta[1], { z: meta[2] }); soma(cc, v, key); }
    });
    dd.p.forEach((v, i) => {
      if (!v) return; const id = di.p[i]; if (!id) return;
      const a = pst.get(id) || [0, 0, 0, 0, 0, 0, 0];
      for (let n = 0; n < 7; n++) a[n] += v[n];
      pst.set(id, a);
      const o = ops.get((pm[id] || [])[0] || 'Desconhecido'); if (o) { o.ep += v[4]; o.minX += v[6]; }
    });
  }
  const pctG = (G) => pct(G.a, G.l), cobG = (G) => pct(G.l - G.u, G.l);
  const resumoG = (G) => ({ tomadas: G.k.size, pct: pctG(G), cobertura: cobG(G) });
  let minX = 0, ep = 0, parados7 = 0;
  for (const v of pst.values()) { minX += v[6]; ep += v[4]; if (v[6] >= 7 * 24 * 60) parados7++; }
  const operadores = [...ops].map(([n, o]) => {
    const r = { n, tomadas: o.k.size, postos: o.postos.size, pct: pctG(o), cobertura: cobG(o), horasParado: Math.round(o.minX / 60), episodios: o.ep };
    r.elegivel = r.tomadas >= RANK_MIN_TOMADAS && r.cobertura != null && r.cobertura >= RANK_MIN_COBERTURA;
    return r;
  }).sort((a, b) => b.tomadas - a.tomadas);
  const concelhos = [...conc].map(([n, c]) => ({ n, s: slug(n), z: c.z || null, tomadas: c.k.size, pct: pctG(c), cobertura: cobG(c) })).sort((a, b) => a.n.localeCompare(b.n, 'pt'));
  const maisParados = [...pst].filter(([, v]) => v[6] > 0).sort((a, b) => b[1][6] - a[1][6]).slice(0, 20).map(([id, v]) => {
    const meta = pm[id] || []; const conhecidas = v[0] - v[3];
    return { id, o: meta[0] || null, m: meta[1] || null, s: meta[1] ? slug(meta[1]) : null, kw: meta[3] || null, esc: meta[4] || null, horas: Math.round(v[6] / 6) / 10, utilizavel: conhecidas > 0 ? pct(conhecidas - v[2], conhecidas) : null, episodios: v[4] };
  });
  const maisEpisodios = [...pst].filter(([, v]) => v[4] > 0).sort((a, b) => b[1][4] - a[1][4]).slice(0, 20).map(([id, v]) => {
    const meta = pm[id] || [];
    return { id, o: meta[0] || null, m: meta[1] || null, s: meta[1] ? slug(meta[1]) : null, kw: meta[3] || null, esc: meta[4] || null, episodios: v[4], horasParcial: Math.round(v[5] / 6) / 10, horasParado: Math.round(v[6] / 6) / 10 };
  });
  const [ano, mm] = m.split('-').map(Number);
  const diasNoMes = new Date(Date.UTC(ano, mm, 0)).getUTCDate();
  return {
    mes: m, provisorio: !!provisorio, geradoEm,
    periodo: { inicio: fic[0].slice(0, 10), fim: fic[fic.length - 1].slice(0, 10), dias: fic.length, diasNoMes, leituras, leiturasPrevistas: fic.length * 48 },
    criterios: { rankingMinTomadas: RANK_MIN_TOMADAS, rankingMinCobertura: RANK_MIN_COBERTURA },
    nacional: { ...resumoG(nacG), postos: pst.size, horasParadoPorPosto: pst.size ? Math.round(minX / 60 / pst.size * 10) / 10 : null, postosParados7Dias: parados7, episodios: ep },
    tipo2: resumoG(t2), ccs2: resumoG(c2),
    operadores, concelhos, maisParados, maisEpisodios,
  };
}
const dirMeses = path.join(DIR_ESTADO, 'meses');
fs.mkdirSync(dirMeses, { recursive: true });
const mesesComDados = [...new Set(fs.readdirSync(dirDias).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 7)))].sort();
for (const m of mesesComDados) {
  if (m >= mes || fs.existsSync(path.join(dirMeses, m + '.json'))) continue;
  const a = agregarMes(m, false);
  if (a) escrever(path.join(dirMeses, m + '.json'), a); // fechado: nunca mais é recalculado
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
function compacto(f) { return { t: f.tomadas, a: f.avariadas, u: f.semInfo, pa: f.pctAgora, p30: f.pct30, c: f.cobertura, c30: f.cobertura30 }; }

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

const diasComDados = fs.readdirSync(dirDias).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).length;
const resumo = {
  fonte: 'Ponto de Acesso Nacional, publicado no portal Mobi.Data (data.mobie.pt)',
  atualizado: geradoEm,                       // hora do ficheiro do portal
  verificadoEm: new Date().toISOString(),     // hora da verificação do EVMag (o portal faz pausas, sobretudo de madrugada)
  historico: { desde: estado.primeiraLeitura, diasNaJanela, leiturasNaJanela: leiturasJanela, diasGuardados: diasComDados, janelaDias: DIAS_JANELA, leiturasHoje: dia.leituras, leiturasPrevistasDia: 48 },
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
  qualidade: { ...qualidade, ...qualidadeCodigos },
};
escrever(path.join(DIR_SAIDA, 'resumo.json'), resumo);

// Barómetro abandonado a 5/12/2026: os meses fechados ficam só no ramo dados (meses/AAAA-MM.json), sem publicação.

const limiteSerie = new Date(new Date(geradoEm).getTime() - SERIE_PUBLICA_DIAS * 864e5).toISOString();
escrever(path.join(DIR_SAIDA, 'serie.json'), {
  campos: ['geradoEm', 'tomadas', 'disponiveis', 'aCarregar', 'avariadas', 'semInfo', 'bloqueadas'],
  linhas: serie.filter((l) => l[0] >= limiteSerie),
});
// código da ferramenta, servido junto com os dados (o WordPress altera JavaScript colado nas páginas)
const fJs = new URL('./ferramenta.js', import.meta.url);
if (fs.existsSync(fJs)) fs.copyFileSync(fJs, path.join(DIR_SAIDA, 'ferramenta.js'));
fs.writeFileSync(path.join(DIR_SAIDA, 'index.html'),
  '<!doctype html><meta charset="utf-8"><title>EVMag · dados de fiabilidade</title><p>Dados para a ferramenta de fiabilidade do <a href="https://evmag.pt">EVMag</a>. Atualizado: ' + geradoEm + '</p>');

console.log(JSON.stringify({
  geradoEm, repetida: leituraRepetida, tomadas: tomadas.length, postos: postos.size,
  concelhos: listaConcelhos.length, avariadasAgora: nac.A + nac.I, semInfo: nac.U,
  diasNaJanela, qualidade: resumo.qualidade, kbDia: Math.round(fs.statSync(fDia).size / 1024),
}));
