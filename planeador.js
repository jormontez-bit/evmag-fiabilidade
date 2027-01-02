/* EVMag · Planeador de viagem e mapa de preços de carregamento
 * Corre em evmag.pt dentro de <div id="evmag-planeador"></div>.
 * Dados: precos.json (GitHub Pages, recolhedor evmag-fiabilidade), carros da window.EVMAG_DB,
 * percursos e moradas pelo intermediário /wp-json/evmag/v1/ (snippet WPCode 13506).
 */
(function () {
  'use strict';
  var ROOT = document.getElementById('evmag-planeador');
  if (!ROOT || ROOT.dataset.ok) return;
  ROOT.dataset.ok = '1';

  var BASE = 'https://jormontez-bit.github.io/evmag-fiabilidade/';
  var API = '/wp-json/evmag/v1/';
  var LEAF = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';
  var G = '#02B169', Y = '#F2B233', R = '#E0365F', CINZA = '#8b98ad';
  var MIN_SOC = 0.20, MAX_SOC = 0.80, DESVIO_KM = 3;
  var FICHA = ['Tipo 2', 'CCS', 'CHAdeMO', 'Industrial', 'Outra'];
  var EST = ['Disponível', 'A carregar', 'Avariada', 'Sem informação', 'Bloqueada'];

  var eur = function (v) { return v.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' }); };
  var km = function (v) { return Math.round(v).toLocaleString('pt-PT') + ' km'; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nice = function (s) { return /^[A-Z0-9 \-]+$/.test(s) && s.length > 4 ? s.toLowerCase().replace(/(^|[ \-])\S/g, function (m) { return m.toUpperCase(); }) : s; };
  var hm = function (min) { var h = Math.floor(min / 60), m = Math.round(min % 60); return h ? h + ' h ' + (m < 10 ? '0' : '') + m : m + ' min'; };
  var num = function (el) { var t = String(el.value || '').trim().replace(',', '.'); if (t === '') return null; var v = parseFloat(t); return isFinite(v) ? v : null; };

  /* ---------- estilos e estrutura ---------- */
  var css = '' +
    '#evmag-planeador,#evmag-planeador *{box-sizing:border-box}' +
    '#evmag-planeador{font:16px/1.5 Inter,system-ui,sans-serif;color:#0F172A;--g:#02B169;margin:24px 0}' +
    '#evmag-planeador .ep-wrap{display:grid;grid-template-columns:minmax(0,380px) minmax(0,1fr);border-radius:18px;overflow:hidden;background:#0F172A;box-shadow:0 10px 40px #0f172a33}' +
    '@media(max-width:900px){#evmag-planeador .ep-wrap{grid-template-columns:minmax(0,1fr)}}' +
    '#evmag-planeador .ep-side{padding:20px;color:#e8edf5;max-height:780px;overflow:auto}' +
    '@media(max-width:900px){#evmag-planeador .ep-side{max-height:none}}' +
    '#evmag-planeador .ep-lab{color:var(--g);font-weight:600;font-size:13px;margin:0 0 4px}' +
    '#evmag-planeador h2.ep-t{font:800 28px/1.1 Montserrat,Inter,sans-serif;margin:0 0 6px;color:#fff}' +
    '#evmag-planeador .ep-d{font-size:14px;color:#a9b6cb;margin:0 0 16px}' +
    '#evmag-planeador label.ep-f{display:block;font-size:12px;color:#9fb0c8;margin:10px 0 4px}' +
    '#evmag-planeador .ep-in{position:relative}' +
    '#evmag-planeador input,#evmag-planeador select{width:100%;height:44px;border-radius:10px;border:1px solid #ffffff26;background:#ffffff0f;color:#fff;padding:0 12px;font-size:16px}' +
    '#evmag-planeador input::placeholder{color:#7f8da5}' +
    '@media(max-width:520px){#evmag-planeador ol.ep-st li.ep-alt{padding-left:0}}' +
    '#evmag-planeador .ep-mais{margin:14px 0 4px;border:1px solid #2a3850;border-radius:10px;padding:0 12px}' +
    '#evmag-planeador .ep-mais>summary,#evmag-planeador .ep-calc>summary{cursor:pointer;color:#cfe1f7;font-size:13px;font-weight:600;padding:11px 0;list-style:revert}' +
    '#evmag-planeador .ep-mais[open]{padding-bottom:12px}' +
    '#evmag-planeador .ep-calc{margin:6px 0 0}#evmag-planeador .ep-calc>summary{font-weight:500;color:#9fb0c8;padding:6px 0}' +
    '#evmag-planeador .ep-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}' +
    '#evmag-planeador .ep-sug{position:absolute;left:0;right:0;top:46px;z-index:1000;background:#fff;color:#0F172A;border-radius:10px;box-shadow:0 10px 30px #0006;overflow:hidden}' +
    '#evmag-planeador .ep-sug button{display:block;width:100%;text-align:left;border:0;background:#fff;padding:10px 12px;font-size:15px;cursor:pointer;min-height:44px}' +
    '#evmag-planeador .ep-sug button:hover{background:#eefaf4}' +
    '#evmag-planeador #ep-a{padding-right:120px!important}' +
    '#evmag-planeador .ep-loc{position:absolute;right:4px;top:4px;height:36px;border:0;border-radius:8px;background:#ffffff1a;color:#fff;padding:0 10px;font-size:13px;cursor:pointer}' +
    '#evmag-planeador .ep-go{width:100%;height:50px;margin-top:16px;border:0;border-radius:12px;background:var(--g);color:#032514;font:800 17px Montserrat,Inter,sans-serif;cursor:pointer}' +
    '#evmag-planeador .ep-go:disabled{opacity:.6;cursor:wait}' +
    '#evmag-planeador .ep-note{font-size:12px;color:#8193ad;margin:8px 0 0}' +
    '#evmag-planeador .ep-msg{margin-top:12px;padding:10px 12px;border-radius:10px;background:#E0365F22;color:#ffd0da;font-size:14px;display:none}' +
    '#evmag-planeador .ep-map{min-height:560px;position:relative;background:#e9eef5}' +
    '#evmag-planeador #ep-mapa{position:absolute;inset:0}' +
    '@media(max-width:900px){#evmag-planeador .ep-map{min-height:0;height:62vh}}' +
    '#evmag-planeador .ep-res{margin-top:18px}' +
    '#evmag-planeador .ep-kpi{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}' +
    '#evmag-planeador .ep-kpi div{background:#ffffff12;border-radius:12px;padding:10px 12px}' +
    '#evmag-planeador .ep-kpi b{display:block;font:800 22px/1.1 Montserrat,Inter,sans-serif;color:#fff}' +
    '#evmag-planeador .ep-kpi .ep-c{background:var(--g)}#evmag-planeador .ep-kpi .ep-c b,#evmag-planeador .ep-kpi .ep-c span{color:#032514}' +
    '#evmag-planeador .ep-kpi span{font-size:13px;color:#a9b6cb}' +
    '#evmag-planeador ol.ep-st{list-style:none;margin:14px 0 0;padding:0}' +
    '#evmag-planeador ol.ep-st li{display:grid;grid-template-columns:30px minmax(0,1fr) auto;gap:10px;padding:10px 0;border-top:1px solid #ffffff1a;cursor:pointer}' +
    '#evmag-planeador .ep-n{width:28px;height:28px;border-radius:50%;background:#fff;color:#0F172A;display:grid;place-items:center;font:800 13px Montserrat,Inter,sans-serif}' +
    '#evmag-planeador .ep-troca{margin-top:6px;background:transparent!important;border:1px solid #3a4a66!important;color:#cfe1f7!important;border-radius:999px!important;padding:4px 10px!important;font-size:12px!important;cursor:pointer;width:auto!important}' +
    '#evmag-planeador ol.ep-st li.ep-alt{display:block!important;cursor:default;padding:4px 0 12px 40px;border-top:0}' +
    '#evmag-planeador ol.ep-st li.ep-alt button{display:block;width:100%!important;text-align:left;background:#ffffff0d!important;border:1px solid #ffffff1a!important;border-radius:10px!important;padding:8px 10px!important;margin:6px 0 0;color:#e8edf5!important;cursor:pointer;font:inherit}' +
    '#evmag-planeador ol.ep-st li.ep-alt button:hover{border-color:' + G + '!important}' +
    '#evmag-planeador ol.ep-st b{color:#fff}#evmag-planeador ol.ep-st small{display:block;color:#a9b6cb;font-size:13px}' +
    '#evmag-planeador .ep-p{font:800 16px Montserrat,Inter,sans-serif;color:#fff;text-align:right}' +
    '#evmag-planeador .ep-act{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}' +
    '#evmag-planeador .ep-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 14px;border-radius:12px;border:1px solid #ffffff33;background:transparent;color:#fff;font-weight:600;font-size:14px;text-decoration:none;cursor:pointer}' +
    '#evmag-planeador .ep-btn.ep-pri{background:var(--g);border-color:var(--g);color:#032514}' +
    '#evmag-planeador .ep-pop b{font:800 15px Montserrat,Inter,sans-serif}#evmag-planeador .ep-pop{font-size:13px;line-height:1.4}' +
    '#evmag-planeador .ep-leg{position:absolute;left:10px;bottom:24px;z-index:500;background:#ffffffee;border-radius:10px;padding:6px 10px;font-size:12px;display:flex;gap:10px}' +
    '#evmag-planeador .ep-leg i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px;vertical-align:-1px}' +
    '#evmag-planeador .ep-met{font-size:13px;color:#5b6678;margin-top:14px;max-width:80ch}' +
    '#evmag-planeador .leaflet-container{font:inherit}' +
    '#evmag-planeador button{text-transform:none!important;letter-spacing:normal!important;box-shadow:none;margin:0;min-width:0;font-family:inherit}' +
    '#evmag-planeador .ep-sug button{display:block!important;width:100%!important;height:auto!important;min-height:44px!important;text-align:left!important;border:0!important;border-bottom:1px solid #e3e7ee!important;border-radius:0!important;background:#fff!important;color:#0F172A!important;padding:11px 12px!important;font:500 15px/1.3 Inter,system-ui,sans-serif!important;cursor:pointer}' +
    '#evmag-planeador .ep-sug button:hover,#evmag-planeador .ep-sug button:focus{background:#eefaf4!important;color:#0F172A!important}' +
    '#evmag-planeador .ep-lbl{width:0!important;height:0!important;background:none!important;border:0!important}' +
    '#evmag-planeador .ep-lbl span{position:absolute;left:0;bottom:9px;transform:translateX(-50%);white-space:nowrap;padding:3px 8px;border-radius:7px;font:800 13px/1.2 Montserrat,Inter,sans-serif;box-shadow:0 2px 8px #0005;border:1px solid #ffffff66;cursor:pointer}' +
    '#evmag-planeador .ep-lbl span::after{content:"";position:absolute;left:50%;top:100%;margin-left:-5px;border:5px solid transparent;border-top-color:inherit;border-top-color:var(--c)}' +
    '#evmag-planeador .ep-zona{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:12px}' +
    '#evmag-planeador .ep-zona button{border:0!important;border-radius:14px!important;padding:12px 14px!important;text-align:left!important;cursor:pointer;height:auto!important;line-height:1.25!important}' +
    '#evmag-planeador .ep-zona button{display:flex!important;flex-direction:column!important;align-items:flex-start!important;justify-content:flex-start!important}' +
    '#evmag-planeador .ep-zona span,#evmag-planeador .ep-zona small{display:block!important}' +
    '#evmag-planeador select option{color:#0F172A}' +
    '#evmag-planeador .ep-zona b{display:block!important;font:800 clamp(20px,2.6vw,28px)/1.1 Montserrat,Inter,sans-serif}' +
    '#evmag-planeador .ep-zona span{font-size:13px;font-weight:600}#evmag-planeador .ep-zona small{display:block;font-size:12px;margin-top:4px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#evmag-planeador .ep-zona button:disabled{opacity:.5;cursor:default}' +
    '#evmag-planeador .ep-zt{font-size:14px;color:#5b6678;margin:14px 0 0}' +
    '#evmag-planeador.ep-estreito .ep-wrap{grid-template-columns:minmax(0,1fr)}#evmag-planeador.ep-estreito .ep-side{max-height:none}#evmag-planeador.ep-estreito .ep-map{min-height:0;height:520px}' +
    '#evmag-planeador.ep-mstreito .ep-zona{grid-template-columns:minmax(0,1fr)}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var lk = document.createElement('link'); lk.rel = 'stylesheet'; lk.href = LEAF + 'leaflet.min.css'; document.head.appendChild(lk);

  ROOT.innerHTML = '' +
    '<div class="ep-wrap"><div class="ep-side">' +
    '<p class="ep-lab">Ferramenta EVMag</p><h2 class="ep-t">Planeador de viagem</h2>' +
    '<p class="ep-d">Partida, destino e carro: o planeador escolhe onde carregar e diz quanto pagas.</p>' +
    '<label class="ep-f" for="ep-a">Partida</label><div class="ep-in"><input id="ep-a" autocomplete="off" placeholder="Localidade ou morada"><button class="ep-loc" id="ep-eu" type="button">◎ Onde estou</button><div class="ep-sug" id="ep-sa" hidden></div></div>' +
    '<label class="ep-f" for="ep-b">Destino</label><div class="ep-in"><input id="ep-b" autocomplete="off" placeholder="Localidade ou morada"><div class="ep-sug" id="ep-sb" hidden></div></div>' +
    '<label class="ep-f" for="ep-car">Carro</label><div class="ep-in"><input id="ep-car" placeholder="Escreve a marca ou o modelo" autocomplete="off"><div class="ep-sug" id="ep-sc" hidden></div></div>' +
    '<div class="ep-row" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div><label class="ep-f" for="ep-soc">Bateria à partida (%)</label><input id="ep-soc" inputmode="numeric" value="90"></div>' +
    '<div><label class="ep-f" for="ep-crit">Paragens</label><select id="ep-crit"><option value="barato">As mais baratas</option><option value="rapido">As mais rápidas</option></select></div></div>' +
    '<label class="ep-f" for="ep-cem">Cartão de carregamento</label><select id="ep-cem"></select>' +
    '<div class="ep-row" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div><label class="ep-f" for="ep-ceme">Energia do cartão (€/kWh, com IVA)</label><input id="ep-ceme" inputmode="decimal"></div>' +
    '<div><label class="ep-f" for="ep-cems">Por carregamento (€, com IVA)</label><input id="ep-cems" inputmode="decimal"></div></div>' +
    '<p class="ep-note" id="ep-cemv" style="margin:6px 0 0"></p>' +
    '<details class="ep-mais" id="ep-mais"><summary>Mais opções: dados do carro, origem dos preços e operador</summary>' +
    '<div class="ep-row"><div><label class="ep-f" for="ep-wltp">Autonomia oficial (km)</label><input id="ep-wltp" inputmode="numeric" placeholder="km"></div>' +
    '<div><label class="ep-f" for="ep-bat">Bateria (kWh)</label><input id="ep-bat" inputmode="decimal" placeholder="kWh"></div>' +
    '<div><label class="ep-f" for="ep-dc">Carga rápida máx. (kW)</label><input id="ep-dc" inputmode="numeric" placeholder="kW"></div></div>' +
    '<label class="ep-f" for="ep-fat">Autonomia em estrada (% da oficial)</label><input id="ep-fat" inputmode="numeric" value="80">' +
    '<p class="ep-note" id="ep-real">Autonomia em estrada considerada: escolhe o carro.</p>' +
    '<label class="ep-f">Origem dos preços do cartão</label><p class="ep-note" id="ep-cemn" style="margin-top:0"></p>' +
    '<label class="ep-f" for="ep-op">Operador dos postos</label><select id="ep-op"><option value="">Qualquer operador</option></select>' +
    '</details>' +
    '<button class="ep-go" id="ep-go" type="button">Planear viagem</button>' +
    '<div class="ep-msg" id="ep-msg" role="status"></div>' +
    '<div class="ep-res" id="ep-res"></div>' +
    '</div><div class="ep-map"><div id="ep-mapa"></div><div class="ep-leg"><span><i style="background:' + G + '"></i>Mais barato</span><span><i style="background:' + Y + '"></i>Intermédio</span><span><i style="background:' + R + '"></i>Mais caro</span></div></div></div>' +
    '<p class="ep-zt" id="ep-zt">Nesta zona do mapa, uma carga de 30 kWh em CCS:</p>' +
    '<div class="ep-zona"><button type="button" id="ep-k1" style="background:' + G + ';color:#032514" disabled><b>–</b><span>o mais barato</span><small></small></button>' +
    '<button type="button" id="ep-k2" style="background:' + Y + ';color:#3a2500" disabled><b>–</b><span>a mediana</span><small></small></button>' +
    '<button type="button" id="ep-k3" style="background:' + R + ';color:#fff" disabled><b>–</b><span>o mais caro</span><small></small></button></div>' +
    '<p class="ep-met" id="ep-met"></p>';

  var $ = function (id) { return document.getElementById(id); };
  // adapta-se à largura da coluna da página (com ou sem barra lateral)
  if (window.ResizeObserver) new ResizeObserver(function () {
    var w = ROOT.clientWidth;
    ROOT.classList.toggle('ep-estreito', w < 820); ROOT.classList.toggle('ep-mstreito', w < 520);
    if (mapa) mapa.invalidateSize();
  }).observe(ROOT);
  function msg(t) { var m = $('ep-msg'); m.textContent = t || ''; m.style.display = t ? 'block' : 'none'; }

  /* ---------- carregar Leaflet, preços e carros ---------- */
  function script(src) { return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); }
  var D = null, CARROS = [], mapa, camPostos, camEtiq, camRota, KZ = [], rotaAtual = null, A = null, B = null;

  function carros() {
    var db = window.EVMAG_DB; var l = db ? (Array.isArray(db) ? db : (db.carros || [])) : [];
    return l.filter(function (c) { return c && c.name && c.range; });
  }
  function esperarCarros(n) {
    CARROS = carros();
    if (CARROS.length || n > 25) {
      return;
    }
    setTimeout(function () { esperarCarros(n + 1); }, 200);
  }

  Promise.all([script(LEAF + 'leaflet.min.js'), fetch(BASE + 'precos.json?t=' + Math.floor(Date.now() / 600000)).then(function (r) { return r.json(); })])
    .then(function (res) { D = res[1]; iniciar(); })
    .catch(function () { msg('Não foi possível carregar o mapa ou os preços. Recarrega a página.'); });
  esperarCarros(0);

  /* ---------- preços ---------- */
  function ivaDe(p) { return p[1] < -24 ? 0.16 : p[0] < 33.6 ? 0.22 : 0.23; }
  // Os preços do ficheiro da MOBI.E são a tarifa do operador do posto (OPC). Somam-se a energia do comercializador (CEME),
  // a ativação por carregamento, o IEC (0,001 €/kWh) e o IVA.
  function cls(t) {
    if (!t[4] || (t[0] === 0 && t[1] === 0 && t[2] === 0)) return 'sem';
    // valores muito acima de todos os outros publicados: erro provável do operador; ficam fora das contas
    if (t[1] > 0.5 || t[0] > 1.5 || t[2] > 5) return 'duv';
    return 'opc';
  }
  // k e s: valores publicados pelos comercializadores, SEM IVA (revistos a 1/1/2027); no ecrã aparecem com IVA
  var IVA_CONT = 0.23;
  // Tarifários revistos a 1/1/2027 (Galp, Goldenergy, Iberdrola, EV Power e Prio sem tabela nova de 2027) nas páginas oficiais de cada comercializador. k e s: SEM IVA.
  // k inclui sempre as tarifas de acesso às redes (TAR). Quem as publica à parte (MyEnable, Via Verde, EVIO, miio)
  // fica com a TAR de 2027 para postos em média tensão fora de vazio somada: 0,0576 €/kWh (Diretiva ERSE n.º 7/2026, art. 23.º).
  // s: ativação por carregamento; a tarifa EGME de 2027 é 0,0520 € (Diretiva ERSE n.º 8/2026).
  var TAR_MT = 0.0576;
  var CEMES = [
    { n: 'Escolhe o teu cartão', k: null, s: null, nenhum: true, f: 'Escolhe na lista o cartão ou a app com que pagas os carregamentos. Se não estiver na lista, escolhe "Outro" e escreve os preços.' },
    { n: 'Galp Electric (fora de vazio, das 8h às 22h)', k: 0.2895, s: 0.0520, f: 'Galp Electric, tabela em vigor desde 1/10/2026, fora de vazio: 0,2895 €/kWh sem IVA (0,3561 € com IVA), já com as tarifas de acesso às redes, mais a tarifa da Mobi.E, 0,0520 € por carregamento, sem IVA.' },
    { n: 'Galp Electric (vazio, das 22h às 8h)', k: 0.2149, s: 0.0520, f: 'Galp Electric, tabela em vigor desde 1/10/2026, em vazio (ciclo diário): 0,2149 €/kWh sem IVA (0,2643 € com IVA), já com as tarifas de acesso às redes, mais a tarifa da Mobi.E, 0,0520 € por carregamento, sem IVA.' },
    { n: 'Goldenergy (não cliente de eletricidade)', k: 0.2778, s: 0.0520, f: 'Goldenergy, tarifário Energia Base para quem não é cliente de eletricidade: 0,2778 €/kWh sem IVA (0,3417 € com IVA), já com as tarifas de acesso às redes, mais a tarifa da Mobi.E, 0,0520 € por carregamento, sem IVA.' },
    { n: 'Goldenergy (cliente de eletricidade)', k: 0.2222, s: 0.0520, f: 'Goldenergy, tarifário Energia Base para clientes de eletricidade: 0,2222 €/kWh sem IVA (0,2733 € com IVA), já com as tarifas de acesso às redes, mais a tarifa da Mobi.E, 0,0520 € por carregamento, sem IVA.' },
    { n: 'ACP Electric (sócio ACP)', k: 0.160 + TAR_MT, s: 0.15, f: 'ACP Electric by EVIO, para sócios do ACP, desde 1/1/2027: 0,160 €/kWh sem IVA, a qualquer hora, mais 0,15 € por carregamento e as tarifas de acesso às redes (contamos 0,0576 €/kWh, média tensão fora de vazio).' },
    { n: 'ACP Electric (não sócio)', k: 0.179 + TAR_MT, s: 0.15, f: 'ACP Electric by EVIO, para quem não é sócio do ACP, desde 1/1/2027: 0,179 €/kWh sem IVA, a qualquer hora, mais 0,15 € por carregamento e as tarifas de acesso às redes (contamos 0,0576 €/kWh, média tensão fora de vazio).' },
    { n: 'EDP Charge (não cliente de energia EDP)', k: 0.2927, s: 0.0520, f: 'EDP Charge, opção simples, desde 1/1/2027: 0,2927 €/kWh sem IVA (0,3600 € com IVA), já com as tarifas de acesso às redes, mais a tarifa da Mobi.E, 0,0520 € por carregamento, sem IVA.' },
    { n: 'EDP Charge (cliente de energia EDP)', k: 0.2342, s: 0.0520, f: 'EDP Charge, opção simples, desde 1/1/2027, com o desconto de 20% para clientes de energia da EDP Comercial: 0,2342 €/kWh sem IVA (0,2881 € com IVA), já com as tarifas de acesso às redes, mais a tarifa da Mobi.E, 0,0520 € por carregamento, sem IVA.' },
    { n: 'EVIO', k: 0.179 + TAR_MT, s: 0.15, f: 'EVIO, desde 1/1/2027: 0,179 €/kWh sem IVA, a qualquer hora, mais 0,15 € por carregamento e as tarifas de acesso às redes (contamos 0,0576 €/kWh, média tensão fora de vazio).' },
    { n: 'EV Power, fora de vazio', k: 0.2696, s: 0.0520, f: 'EV Power, média tensão, fora de vazio (tabela de janeiro de 2026): 0,2696 €/kWh sem IVA (0,3316 € com IVA), já com as tarifas de acesso às redes, mais a tarifa da Mobi.E, 0,0520 € por carregamento, sem IVA.' },
    { n: 'EV Power, vazio', k: 0.1848, s: 0.0520, f: 'EV Power, média tensão, em vazio (tabela de janeiro de 2026): 0,1848 €/kWh sem IVA (0,2273 € com IVA), já com as tarifas de acesso às redes, mais a tarifa da Mobi.E, 0,0520 € por carregamento, sem IVA.' },
    { n: 'FactorENERGIA, fora de vazio', k: 0.2995, s: 0.0522, f: 'FactorENERGIA (cartão VE): 0,2995 €/kWh sem IVA fora de vazio, com tarifas de acesso incluídas, mais 0,0522 € por carregamento. Tabela em vigor desde 1/1/2027.' },
    { n: 'FactorENERGIA, vazio', k: 0.2107, s: 0.0522, f: 'FactorENERGIA (cartão VE): 0,2107 €/kWh sem IVA em vazio, com tarifas de acesso incluídas, mais 0,0522 € por carregamento. Tabela em vigor desde 1/1/2027.' },
    { n: 'Iberdrola (não cliente)', k: 0.2486, s: 0.0520, f: 'Iberdrola, Cartão de Mobilidade Elétrica (preço de dezembro de 2026): 0,2486 €/kWh sem IVA (0,3058 € com IVA), já com as tarifas de acesso às redes, mais a tarifa da Mobi.E, 0,0520 € por carregamento, sem IVA.' },
    { n: 'Iberdrola (cliente de eletricidade)', k: 0.1989, s: 0.0520, f: 'Iberdrola, com o desconto de 20% para clientes de eletricidade (preço de dezembro de 2026): 0,1989 €/kWh sem IVA (0,2446 € com IVA), já com as tarifas de acesso às redes, mais a tarifa da Mobi.E, 0,0520 € por carregamento, sem IVA.' },
    { n: 'MEO Energia (MEO M5/M4)', k: 0.225, s: 0.0520, f: 'MEO Energia, tarifa fixa para clientes MEO Energia com MEO M5/M4: 0,2250 €/kWh sem IVA (0,2768 € com IVA), já com as tarifas de acesso às redes, mais a tarifa da Mobi.E, 0,0520 € por carregamento, sem IVA.' },
    { n: 'MEO Energia (MEO M3/M2)', k: 0.25, s: 0.0520, f: 'MEO Energia, tarifa fixa para clientes MEO Energia com MEO M3/M2: 0,2500 €/kWh sem IVA (0,3075 € com IVA), já com as tarifas de acesso às redes, mais a tarifa da Mobi.E, 0,0520 € por carregamento, sem IVA.' },
    { n: 'miio (sem subscrição)', k: 0.27 + TAR_MT, s: 0.0520, f: 'miio sem subscrição: 0,27 €/kWh sem IVA. Somam-se as tarifas de acesso às redes (contamos 0,0576 €/kWh, média tensão fora de vazio) e a ativação da Mobi.E, 0,0520 €.' },
    { n: 'miio one (com subscrição)', k: 0.20 + TAR_MT, s: 0.0520, f: 'miio one: 0,20 €/kWh sem IVA. Somam-se as tarifas de acesso às redes (contamos 0,0576 €/kWh, média tensão fora de vazio) e a ativação da Mobi.E, 0,0520 €. A subscrição (4,99 €/mês) não entra na conta.' },
    { n: 'MyEnable (Enable Mobility)', ate: '2027-01-15', k: 0.12 + TAR_MT, s: 0.0520, f: 'MyEnable, até 15/1/2027: 0,12 €/kWh sem IVA no continente, mais as tarifas de acesso às redes (contamos 0,0576 €/kWh, média tensão fora de vazio) e a tarifa da Mobi.E, 0,0520 €.' },
    { n: 'MyEnable (Enable Mobility)', de: '2027-01-16', k: 0.135 + TAR_MT, s: 0.0520, f: 'MyEnable, desde 16/1/2027: 0,135 €/kWh sem IVA no continente, mais as tarifas de acesso às redes (contamos 0,0576 €/kWh, média tensão fora de vazio) e a tarifa da Mobi.E, 0,0520 €.' },
    { n: 'Prio Electric (fora de vazio)', k: 0.1399 + TAR_MT, s: 0.0520, f: 'Prio Electric, tarifário de junho de 2026: 0,1399 €/kWh sem IVA fora de vazio, mais as tarifas de acesso às redes (contamos 0,0576 €/kWh, média tensão fora de vazio) e a tarifa da Mobi.E, 0,0520 €.' },
    { n: 'Repsol', k: 0.2868, s: 0.0521, f: 'Repsol, pessoas singulares: 0,2868 €/kWh sem IVA (0,3528 € com IVA), energia e redes incluídas, mais 0,0521 € de ativação por carregamento, sem IVA.' },
    { n: 'Repsol (empresas)', k: 0.262, s: 0.0521, f: 'Repsol, tarifário para empresas: 0,262 €/kWh sem IVA (0,3223 € com IVA), energia e redes incluídas, mais 0,0521 € de ativação por carregamento, sem IVA.' },
    { n: 'Via Verde Electric', k: 0.148 + TAR_MT, s: 0.0520, f: 'Via Verde Electric: 0,148 €/kWh sem IVA, mais as tarifas de acesso às redes (contamos 0,0576 €/kWh, média tensão fora de vazio) e a tarifa da Mobi.E, 0,0520 €. A mensalidade da Via Verde não entra na conta.' },
    { n: 'myAtlante (Atlante)', tudo: 0.60, k: 0.15 + TAR_MT, s: 0.0520, f: 'myAtlante, desde 1/1/2027: nos postos rápidos e ultrarrápidos (50 kW ou mais) de qualquer operador pagas 0,60 €/kWh, tudo incluído (energia, posto, taxas e IVA). Nos postos lentos, 0,15 €/kWh sem IVA mais as tarifas de acesso às redes (contamos 0,0576 €/kWh, média tensão fora de vazio), o preço do posto e a tarifa da Mobi.E.' },
    { n: 'myAtlante com AtlanteGo', tudo: 0.54, k: 0.14 + TAR_MT, s: 0.0520, f: 'myAtlante com a subscrição AtlanteGo, desde 1/1/2027: 0,54 €/kWh nos postos rápidos e ultrarrápidos (50 kW ou mais), tudo incluído. Nos postos lentos, 0,14 €/kWh sem IVA mais as restantes parcelas. A mensalidade não entra na conta.' },
    { n: 'Outro: escreve o teu', k: null, s: null, f: 'Escreve os preços do teu cartão com IVA, como aparecem na app ou no tarifário, já com as tarifas de acesso às redes.' }
  ];
  CEMES = CEMES.filter(function (c) { return (!c.ate || new Date() <= new Date(c.ate + 'T23:59:59')) && (!c.de || new Date() >= new Date(c.de + 'T00:00:00')); }); // tarifários de campanha saem sozinhos no fim do prazo
  // os campos mostram os preços COM IVA do continente; as contas usam-nos sem IVA e aplicam depois o IVA da região do posto
  function ceme() { var k = num($('ep-ceme')), s = num($('ep-cems')); if (k == null || k < 0) return null; if (k >= 1.5) k = k / 100; return { k: k / (1 + IVA_CONT), s: s != null && s >= 0 ? s / (1 + IVA_CONT) : 0 }; }
  var f4 = function (v) { return (Math.round(v * 10000) / 10000).toFixed(4).replace('.', ','); };
  function mostrarPreco() {
    var ce = ceme();
    $('ep-cemv').innerHTML = tudoInc() ? 'Nos postos rápidos de 50 kW ou mais pagas ' + f4(tudoInc()).slice(0, 4) + ' €/kWh, tudo incluído. Os preços em baixo, com IVA, são os dos postos lentos, a que se soma o preço do posto.' : CEMES[+$('ep-cem').value].nenhum ? 'Escolhe o teu cartão para veres quanto custa cada carga.' : ce ? 'Preços com IVA. A cada carga soma-se o preço do posto.' : 'Escreve os preços do teu cartão, com IVA, como aparecem na app ou no tarifário.';
  }
  $('ep-cem').innerHTML = CEMES.map(function (c, i) { return '<option value="' + i + '">' + esc(c.n) + '</option>'; }).join('');
  $('ep-cem').value = '0'; // sem cartão escolhido à partida
  function aplicarCeme() {
    var c = CEMES[+$('ep-cem').value];
    if (c.k != null) { $('ep-ceme').value = f4(c.k * (1 + IVA_CONT)); $('ep-cems').value = f4(c.s * (1 + IVA_CONT)); }
    else { $('ep-ceme').value = ''; $('ep-cems').value = ''; } // "Outro": sem preços de outro cartão
    $('ep-cemn').textContent = c.f;
    mostrarPreco();
    if (mapa) colorir();
  }
  $('ep-cem').addEventListener('change', aplicarCeme);
  // "Outro": abre as opções para o leitor escrever os preços do seu cartão
  $('ep-cem').addEventListener('change', function () { if (CEMES[+$('ep-cem').value].k == null && !CEMES[+$('ep-cem').value].nenhum) $('ep-ceme').focus(); });
  ['ep-ceme', 'ep-cems'].forEach(function (id) { $(id).addEventListener('input', function () { $('ep-cem').value = String(CEMES.length - 1); $('ep-cemn').textContent = CEMES[CEMES.length - 1].f; mostrarPreco(); if (mapa) colorir(); }); });
  aplicarCeme();
  // custo de E kWh numa tomada; pw = potência média da carga (kW)
  // tarifário de preço único nos postos rápidos (myAtlante): o preço já traz posto, taxas e IVA
  function tudoInc() { var c = CEMES[+$('ep-cem').value]; return c && c.tudo ? c.tudo : null; }
  function custo(p, tm, E, pw) {
    var t = D.tar[tm[2]], c = cls(t); if (c !== 'opc') return null;
    var min = E / pw * 60, ce = ceme(), tu = tudoInc();
    if (tu && (tm[0] === 1 || tm[0] === 2) && (tm[1] || 0) >= 50) return { c: c, min: min, tot: tu * E, tx: ivaDe(p), ok: true, t: t, tudo: tu };
    var cs = CEMES[+$('ep-cem').value], od = cs && cs.opDesc, fx = od && new Date() <= new Date(od.ate + 'T23:59:59') && od.re.test(D.ops[p[2]] || '') ? od.x : 1;
    var base = (t[0] * E + t[1] * min + t[2]) * fx + (ce ? ce.k * E + ce.s : 0) + 0.001 * E;
    var tx = ivaDe(p);
    return { c: c, min: min, tot: base * (1 + tx), tx: tx, ok: !!ce, t: t, desc: fx < 1 };
  }
  function dcCarro() { var v = num($('ep-dc')); return v == null ? 100 : v; }
  // versões que a base do EVMag ainda não marca, mas que não têm carregamento rápido DC (confirmado pela marca)
  var SEM_DC = { 'Renault 5 E-TECH five 95 cv': 1 };
  function pmed(tm) { var kw = tm[1] > 0 && tm[1] <= 1000 ? tm[1] : 50; return Math.min(kw, dcCarro()) * 0.75; }
  // melhor tomada DC (CCS) não avariada de um posto, para E kWh
  var PARAR_ATE = 0.5;
  var SO_CONHECIDOS = false; // quando true, ignora tomadas sem informação de estado
  function melhorDC(p, E) {
    var b = null;
    p[5].forEach(function (tm) {
      if (tm[0] !== 1 || tm[3] === 2 || (SO_CONHECIDOS && tm[3] === 3)) return;
      var kw = tm[1] > 0 && tm[1] <= 1000 ? tm[1] : 50; if (kw < 50) return;
      var r = custo(p, tm, E, pmed(tm)); if (!r) return;
      r.tm = tm; r.kw = kw;
      if (!b || (r.ok && !b.ok) || (r.ok === b.ok && r.tot < b.tot)) b = r;
    });
    return b;
  }

  /* ---------- mapa ---------- */
  function iniciar() {
    mapa = L.map('ep-mapa', { preferCanvas: true, zoomControl: true }).setView([39.6, -8.2], 7);
    mapa.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© colaboradores do <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Percursos © <a href="https://openrouteservice.org">openrouteservice.org</a> by HeiGIT' }).addTo(mapa);
    camPostos = L.layerGroup().addTo(mapa); camEtiq = L.layerGroup().addTo(mapa); camRota = L.layerGroup().addTo(mapa);
    var rnd = L.canvas({ padding: 0.3 });
    D.p.forEach(function (p) {
      if (!p[5].some(function (t) { return t[0] === 1; })) return; // só postos com CCS
      var m = L.circleMarker([p[0], p[1]], { renderer: rnd, radius: 5, weight: 1, color: '#fff', fillColor: CINZA, fillOpacity: 0.9 });
      m.p = p; m.on('click', function () { m.bindPopup(popup(p)).openPopup(); });
      camPostos.addLayer(m);
    });
    var cont = {}; D.p.forEach(function (p) { if (p[5].some(function (t) { return t[0] === 1; })) cont[D.ops[p[2]]] = (cont[D.ops[p[2]]] || 0) + 1; });
    $('ep-op').innerHTML = '<option value="">Qualquer operador</option>' + Object.keys(cont).filter(function (o) { return cont[o] >= 5; }).sort(function (a, b) { return cont[b] - cont[a]; }).map(function (o) { return '<option value="' + esc(o) + '">' + esc(nice(o)) + ' (' + cont[o] + ' postos)</option>'; }).join('');
    mapa.on('moveend', colorir); colorir();
    repor();
    // abre na zona onde o leitor está (se autorizar) e usa esse ponto como partida
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition(function (pos) {
      if (rotaAtual) return;
      mapa.setView([pos.coords.latitude, pos.coords.longitude], 12);
      L.circleMarker([pos.coords.latitude, pos.coords.longitude], { radius: 7, color: '#fff', weight: 3, fillColor: '#4aa8ff', fillOpacity: 1 }).bindTooltip('Estás aqui').addTo(mapa);
      if (!A && !$('ep-a').value) { A = { nome: 'A minha localização', lat: pos.coords.latitude, lng: pos.coords.longitude }; $('ep-a').value = A.nome; }
    }, function () {}, { timeout: 8000, maximumAge: 600000 });
    var dt = function (s) { return s ? new Date(s).toLocaleString('pt-PT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '?'; };
    ['ep-k1', 'ep-k2', 'ep-k3'].forEach(function (id, i) { $(id).onclick = function () { if (KZ[i]) irPara(KZ[i]); }; });
    $('ep-met').innerHTML = 'Preços da rede MOBI.E publicados a ' + esc(dt(D.pub)) + '; estado das tomadas de ' + esc(dt(D.nap)) + '. Os preços que a MOBI.E publica para cada tomada são a tarifa do operador do posto. A ferramenta soma-lhe a energia e a ativação do comercializador escolhido, o imposto especial de consumo (0,001 €/kWh) e o IVA (23% no Continente, 22% na Madeira, 16% nos Açores): é o preço de quem carrega com um cartão ou app de comercializador na rede MOBI.E. O pagamento direto no posto (cartão bancário) tem preço próprio, que não está neste ficheiro. O mapa mostra os postos com tomada CCS, com a cor do custo de uma carga de 30 kWh em relação aos postos visíveis. O planeador evita tomadas avariadas, carrega até 80% e chega a cada posto com pelo menos 20%. Consumo real estimado a partir da autonomia WLTP: é uma estimativa, que muda com a velocidade, o frio e o relevo.';
  }
  function colorir() {
    var b = mapa.getBounds().pad(0.05), vis = [];
    camPostos.eachLayer(function (m) { if (b.contains(m.getLatLng())) { var r = melhorDC(m.p, 30); m.r = r; if (r && r.ok) vis.push(r.tot); } });
    vis.sort(function (a, c) { return a - c; });
    var q1 = vis[Math.floor(vis.length / 3)], q2 = vis[Math.floor(vis.length * 2 / 3)];
    camPostos.eachLayer(function (m) {
      if (!b.contains(m.getLatLng())) return;
      var r = m.r, tu = tudoInc(), col = !r || !r.ok ? CINZA : tu ? (r.tot <= tu * 30 + 0.005 ? G : r.tot <= tu * 30 * 1.2 ? Y : R) : vis.length < 3 ? CINZA : r.tot <= q1 ? G : r.tot <= q2 ? Y : R;
      m.col = col; m.setStyle({ fillColor: col, radius: mapa.getZoom() >= 11 ? 7 : 5 });
    });
    zona(b); etiquetas(b);
  }
  // cartões do mais barato, da mediana e do mais caro na zona visível (clicáveis)
  function zona(b) {
    var tu = tudoInc();
    if (tu) {
      KZ = [];
      ['ep-k1', 'ep-k2', 'ep-k3'].forEach(function (id) { $(id).style.display = 'none'; });
      var nr = 0, nl = 0; camPostos.eachLayer(function (m) { if (m.r && m.r.ok && b.contains(m.getLatLng())) { if (m.r.tudo) nr++; else nl++; } });
      $('ep-zt').textContent = 'Com a ' + CEMES[+$('ep-cem').value].n + ', uma carga de 30 kWh custa ' + eur(tu * 30) + ' em qualquer posto rápido de 50 kW ou mais, seja de que operador for' + (nr ? ' (' + nr.toLocaleString('pt-PT') + ' nesta zona do mapa, a verde)' : '') + '. Os postos CCS mais lentos não têm preço único e aparecem a amarelo ou vermelho quando ficam mais caros. Para comparar os preços dos postos, escolhe outro cartão.';
      return;
    }
    ['ep-k1', 'ep-k2', 'ep-k3'].forEach(function (id) { $(id).style.display = ''; });
    var l = []; camPostos.eachLayer(function (m) { if (m.r && m.r.ok && b.contains(m.getLatLng())) l.push(m); });
    l.sort(function (a, c) { return a.r.tot - c.r.tot; });
    // com menos de 3 postos não se repete o mesmo posto em vários cartões
    KZ = l.length >= 3 ? [l[0], l[Math.floor(l.length / 2)], l[l.length - 1]] : l.length === 2 ? [l[0], null, l[1]] : l.length === 1 ? [l[0], null, null] : [];
    var rot = l.length === 1 ? ['o único com preço', '', ''] : ['o mais barato', 'a mediana', 'o mais caro'];
    ['ep-k1', 'ep-k2', 'ep-k3'].forEach(function (id, i) {
      var bt = $(id), m = KZ[i];
      bt.style.display = (l.length && !m) ? 'none' : '';
      bt.disabled = !m; bt.querySelector('b').textContent = m ? eur(m.r.tot) : '–';
      bt.querySelector('span').textContent = rot[i];
      bt.querySelector('small').textContent = m ? nice(D.ops[m.p[2]]) + ', ' + D.mun[m.p[3]] : '';
    });
    $('ep-zt').textContent = !l.length ? 'Nesta zona do mapa não há postos CCS com preço comparável.' :
      'Nesta zona do mapa, uma carga de 30 kWh em CCS (' + (l.length === 1 ? '1 posto com preço comparável' : l.length.toLocaleString('pt-PT') + ' postos com preço comparável') + ')' + (l.length < 3 ? '. Afasta o mapa para comparar mais postos:' : ':');
  }
  function irPara(m) { mapa.setView(m.getLatLng(), Math.max(mapa.getZoom(), 14)); setTimeout(function () { m.bindPopup(popup(m.p)).openPopup(); }, 350); ROOT.scrollIntoView({ behavior: 'smooth' }); }
  // caixas de preço coloridas no mapa, sem sobreposições
  function etiquetas(b) {
    camEtiq.clearLayers();
    if (mapa.getZoom() < 10) return;
    var l = [];
    camPostos.eachLayer(function (m) { if (m.r && m.r.ok && m.col !== CINZA && b.contains(m.getLatLng())) l.push(m); });
    var hx = function (m) { return ((Math.round(m.p[0] * 1e5) ^ Math.round(m.p[1] * 1e5)) * 2654435761 >>> 0) % 9973; };
    l.sort(function (a, c) { return hx(a) - hx(c); });
    var postos = [];
    l.forEach(function (m) {
      var pt = mapa.latLngToContainerPoint(m.getLatLng()), w = 70, h = 24, x = pt.x - w / 2, y = pt.y - h - 10;
      for (var i = 0; i < postos.length; i++) { var q = postos[i]; if (x < q[0] + w + 4 && x + w + 4 > q[0] && y < q[1] + h + 4 && y + h + 4 > q[1]) return; }
      postos.push([x, y]);
      var tc = m.col === R ? '#fff' : m.col === Y ? '#3a2500' : '#032514';
      var mk = L.marker(m.getLatLng(), { icon: L.divIcon({ className: 'ep-lbl', html: '<span style="background:' + m.col + ';color:' + tc + ';--c:' + m.col + '">' + esc(eur(m.r.tot)) + '</span>', iconSize: [0, 0], iconAnchor: [0, 0] }), keyboard: false });
      mk.on('click', function () { m.bindPopup(popup(m.p)).openPopup(); });
      camEtiq.addLayer(mk);
    });
  }
  function duvTxt(t) {
    var v = []; if (t[0]) v.push(String(t[0]).replace('.', ',') + ' €/kWh'); if (t[1]) v.push(String(t[1]).replace('.', ',') + ' €/min'); if (t[2]) v.push(String(t[2]).replace('.', ',') + ' € por sessão');
    return '<b>preço publicado duvidoso</b><br><span style="font-size:11px">A MOBI.E indica ' + v.join(' + ') + ' (sem IVA), muito acima dos outros postos. Fica fora das contas até ser corrigido.</span>';
  }
  function popup(p) {
    var linhas = p[5].map(function (tm) {
      var kw = tm[1] > 0 && tm[1] <= 1000 ? tm[1].toLocaleString('pt-PT') + ' kW' : 'potência ?';
      var r = custo(p, tm, 30, tm[0] === 1 || tm[0] === 2 ? pmed(tm) : Math.min(tm[1] || 22, 11));
      return '<div>' + FICHA[tm[0]] + ' · ' + kw + ' · ' + EST[tm[3]] + '<br>' + (r ? '<b>' + eur(r.tot) + (r.ok ? '' : ' + comercializador') + '</b> por 30 kWh' : cls(D.tar[tm[2]]) === 'duv' ? duvTxt(D.tar[tm[2]]) : '<b>sem preço</b>') + '</div>';
    }).join('<hr style="margin:6px 0;border:0;border-top:1px solid #e3e7ee">');
    return '<div class="ep-pop"><b>' + esc(nice(D.ops[p[2]])) + '</b><br>' + esc(D.mun[p[3]]) + ' · ' + esc(p[4]) + '<hr style="margin:6px 0;border:0;border-top:1px solid #e3e7ee">' + linhas +
      '<div style="margin-top:6px"><a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + p[0] + ',' + p[1] + '">Google Maps</a> · <a target="_blank" rel="noopener" href="https://waze.com/ul?ll=' + p[0] + ',' + p[1] + '&navigate=yes&utm_source=evmag.pt">Waze</a> · <a target="_blank" rel="noopener" href="https://maps.apple.com/directions?destination=' + p[0] + ',' + p[1] + '&mode=driving">Apple Maps</a></div></div>';
  }

  /* ---------- carro ---------- */
  function atualizarReal() {
    var w = num($('ep-wltp')), f = num($('ep-fat')) || 80;
    $('ep-real').textContent = w ? 'Autonomia em estrada considerada: ' + km(w * f / 100) + ' (' + f + '% dos ' + km(w) + ' WLTP).' : 'Autonomia em estrada considerada: escolhe o carro ou escreve a autonomia WLTP.';
  }
  // preferências e última viagem guardadas só neste browser (sem conta)
  var CHAVE = 'evmag-planeador-v2'; // v2: preços do cartão guardados com IVA
  function guardar(comViagem) {
    try {
      var g = { car: $('ep-car').value, wltp: $('ep-wltp').value, bat: $('ep-bat').value, dc: $('ep-dc').value, soc: $('ep-soc').value, fat: $('ep-fat').value,
        cem: (CEMES[+$('ep-cem').value] || {}).n, ceme: $('ep-ceme').value, cems: $('ep-cems').value, crit: $('ep-crit').value, op: $('ep-op').value };
      var ant = JSON.parse(localStorage.getItem(CHAVE) || '{}');
      g.A = comViagem && A && A.nome !== 'A minha localização' ? A : ant.A; g.B = comViagem && B ? B : ant.B;
      localStorage.setItem(CHAVE, JSON.stringify(g));
    } catch (e) {}
  }
  function repor() {
    var g; try { g = JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { g = null; }
    if (!g) return;
    ['car', 'wltp', 'bat', 'dc', 'soc', 'fat'].forEach(function (k) { if (g[k] != null && g[k] !== '') $({ car: 'ep-car', wltp: 'ep-wltp', bat: 'ep-bat', dc: 'ep-dc', soc: 'ep-soc', fat: 'ep-fat' }[k]).value = g[k]; });
    var ci = CEMES.findIndex(function (c) { return c.n === g.cem; });
    if (ci > -1) { $('ep-cem').value = String(ci); aplicarCeme(); if (CEMES[ci].k == null) { $('ep-ceme').value = g.ceme || ''; $('ep-cems').value = g.cems || ''; } }
    if (g.crit) $('ep-crit').value = g.crit;
    if (g.op && [].some.call($('ep-op').options, function (o) { return o.value === g.op; })) $('ep-op').value = g.op;
    if (g.A && g.A.lat) { A = g.A; $('ep-a').value = g.A.nome; }
    if (g.B && g.B.lat) { B = g.B; $('ep-b').value = g.B.nome; }
    atualizarReal();
    if (g.car) msg('Repusemos o teu carro, o cartão e a última viagem. Muda o que quiseres e carrega em Planear viagem.');
  }
  function invalidar() {
    if (!ultimo) return;
    ultimo = null; camRota && camRota.clearLayers();
    $('ep-res').innerHTML = '<p class="ep-msg" style="display:block;background:#F2B23322;color:#ffe3a8">Alteraste os dados da viagem. Carrega em Planear viagem para atualizar o percurso e os custos.</p>';
  }
  function semAc(t) { return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9.]+/g, ' ').trim(); }
  var carSel = -1, carLista = [];
  function escolherCarro(c) {
    $('ep-car').value = c.name; $('ep-sc').hidden = true;
    $('ep-wltp').value = c.range || ''; $('ep-bat').value = c.bat ? String(c.bat).replace('.', ',') : ''; $('ep-dc').value = SEM_DC[c.name] ? '0' : (c.charge || '');
    atualizarReal(); invalidar(); guardar(false);
    var falta = [];
    if (!c.bat) falta.push('a capacidade da bateria (kWh)');
    if (!c.charge && !SEM_DC[c.name]) falta.push('a potência máxima de carga rápida (kW; 0 se não tiver carregamento rápido)');
    if (falta.length) $('ep-mais').open = true;
    if (SEM_DC[c.name]) msg('Esta versão não tem carregamento rápido DC: o planeador só faz viagens que não precisem de parar para carregar.');
    else msg(falta.length ? 'Falta-nos ' + falta.join(' e ') + ' deste carro. Vê na ficha técnica e escreve em Mais opções, abaixo.' : '');
  }
  function mostrarCarros() {
    var q = semAc($('ep-car').value), caixa = $('ep-sc');
    if (!q || !CARROS.length) { caixa.hidden = true; return; }
    var p = q.split(' ');
    carLista = CARROS.filter(function (c) { var n = semAc(c.name); return p.every(function (w) { return n.indexOf(w) > -1; }); }).slice(0, 8);
    carSel = -1;
    if (!carLista.length) { caixa.innerHTML = '<button type="button" disabled>Não encontrei esse carro na base do EVMag. Escreve os dados à mão.</button>'; caixa.hidden = false; return; }
    caixa.innerHTML = carLista.map(function (c, i) { return '<button type="button" data-i="' + i + '">' + esc(c.name) + (c.range ? ' <span style="color:#64748B">· ' + c.range + ' km WLTP</span>' : '') + '</button>'; }).join('');
    caixa.hidden = false;
  }
  $('ep-car').addEventListener('input', mostrarCarros);
  $('ep-car').addEventListener('focus', function () { if ($('ep-car').value) mostrarCarros(); });
  $('ep-sc').addEventListener('mousedown', function (e) { e.preventDefault(); });
  $('ep-sc').addEventListener('click', function (e) { var b = e.target.closest('button[data-i]'); if (b) escolherCarro(carLista[+b.dataset.i]); });
  $('ep-car').addEventListener('keydown', function (e) {
    var bs = $('ep-sc').querySelectorAll('button[data-i]'); if ($('ep-sc').hidden || !bs.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); carSel = (carSel + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length; bs.forEach(function (b, i) { b.style.background = i === carSel ? '#eefaf4' : ''; }); }
    else if (e.key === 'Enter') { e.preventDefault(); escolherCarro(carLista[carSel > -1 ? carSel : 0]); }
    else if (e.key === 'Escape') { $('ep-sc').hidden = true; }
  });
  $('ep-car').addEventListener('blur', function () { setTimeout(function () { $('ep-sc').hidden = true; }, 200); });
  $('ep-car').addEventListener('change', function () {
    var c = CARROS.find(function (x) { return x.name === $('ep-car').value; });
    if (!c) return;
    $('ep-wltp').value = c.range || ''; $('ep-bat').value = c.bat ? String(c.bat).replace('.', ',') : ''; $('ep-dc').value = c.charge || '';
    atualizarReal();
    if (!c.bat) msg('A base do EVMag não tem a capacidade da bateria deste carro: escreve-a no campo Bateria.'); else msg('');
  });
  ['ep-wltp', 'ep-fat'].forEach(function (id) { $(id).addEventListener('input', atualizarReal); });
  ['ep-wltp', 'ep-bat', 'ep-dc', 'ep-soc', 'ep-fat', 'ep-a', 'ep-b'].forEach(function (id) { $(id).addEventListener('input', invalidar); });

  /* ---------- moradas ---------- */
  function autocompletar(inp, caixa, definir) {
    var t = null, seq = 0;
    inp.addEventListener('input', function () {
      definir(null); clearTimeout(t);
      var q = inp.value.trim(); if (q.length < 3) { caixa.hidden = true; return; }
      t = setTimeout(function () {
        var my = ++seq;
        fetch(API + 'local?q=' + encodeURIComponent(q)).then(function (r) { return r.json(); }).then(function (l) {
          if (my !== seq) return;
          if (!Array.isArray(l) || !l.length) { caixa.hidden = true; return; }
          var vistos = {};
          l = l.map(function (x) { x.nome = String(x.nome).replace(/ Municipality\b/g, '').replace(/, [A-Z]{2}(?=,)/g, '').replace(/, Portugal$/, ''); return x; })
            .filter(function (x) { if (vistos[x.nome]) return false; vistos[x.nome] = 1; return true; });
          caixa.innerHTML = l.map(function (x, i) { return '<button type="button" data-i="' + i + '">' + esc(x.nome) + '</button>'; }).join('');
          caixa.hidden = false;
          caixa.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; var x = l[+b.dataset.i]; inp.value = x.nome; definir(x); caixa.hidden = true; };
        }).catch(function () { caixa.hidden = true; });
      }, 350);
    });
    inp.addEventListener('blur', function () { setTimeout(function () { caixa.hidden = true; }, 200); });
  }
  autocompletar($('ep-a'), $('ep-sa'), function (x) { A = x; });
  autocompletar($('ep-b'), $('ep-sb'), function (x) { B = x; });
  $('ep-eu').onclick = function () {
    if (!navigator.geolocation) { msg('Este browser não dá a localização.'); return; }
    msg('A procurar onde estás…');
    navigator.geolocation.getCurrentPosition(function (pos) {
      A = { nome: 'A minha localização', lat: pos.coords.latitude, lng: pos.coords.longitude }; $('ep-a').value = A.nome; msg('');
    }, function () { msg('Não foi possível saber onde estás. Escreve a localidade de partida.'); }, { timeout: 8000, maximumAge: 600000 });
  };

  /* ---------- planear ---------- */
  function hav(a, b, c, d) { var r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2); var h = x * x + Math.cos(a * r) * Math.cos(c * r) * y * y; return 12742 * Math.asin(Math.sqrt(h)); }

  $('ep-go').onclick = function () {
    msg('');
    if (!A && !B) { msg('Escolhe a partida e o destino na lista que aparece ao escrever.'); $('ep-a').focus(); return; }
    if (!A) { msg('Escolhe a partida na lista que aparece ao escrever.'); $('ep-a').focus(); return; }
    if (!B) { msg('Escolhe o destino na lista que aparece ao escrever.'); $('ep-b').focus(); return; }
    if (!$('ep-car').value.trim() && !num($('ep-wltp'))) { msg('Escolhe o carro na lista que aparece ao escrever.'); $('ep-car').focus(); return; }
    var wltp = num($('ep-wltp')), bat = num($('ep-bat')), soc0 = (num($('ep-soc')) || 90) / 100, fat = (num($('ep-fat')) || 80) / 100;
    function falta(id, t) { $('ep-mais').open = true; msg(t); $(id).focus(); }
    if (!wltp) { falta('ep-wltp', 'Falta a autonomia oficial do carro, em quilómetros: escreve-a em Mais opções (vem na ficha técnica).'); return; }
    if (!bat) { falta('ep-bat', 'Falta a capacidade da bateria do carro, em kWh: escreve-a em Mais opções (vem na ficha técnica).'); return; }
    if (num($('ep-dc')) == null) { falta('ep-dc', 'Falta a potência máxima de carga rápida do carro, em kW: escreve-a em Mais opções (vem na ficha técnica; 0 se o carro não tiver carregamento rápido).'); return; }
    if (CEMES[+$('ep-cem').value].nenhum) { msg('Escolhe o teu cartão de carregamento na lista, ou "Outro" para escreveres os preços.'); $('ep-cem').focus(); return; }
    if (soc0 <= MIN_SOC || soc0 > 1) { msg('A bateria à partida tem de estar entre 21% e 100%.'); return; }
    var Rk = wltp * fat; // autonomia real com bateria cheia
    var bt = $('ep-go'); bt.disabled = true; bt.textContent = 'A calcular…';
    fetch(API + 'percurso', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pontos: [[A.lng, A.lat], [B.lng, B.lat]] }) })
      .then(function (r) { return r.json().catch(function () { return { message: r.status === 429 ? 'O planeador atingiu o limite de pedidos. Volta a tentar mais tarde.' : 'O serviço de percursos não respondeu. Tenta de novo daqui a pouco.' }; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok || !x.j.linha) throw new Error((x.j && x.j.message) || 'Não foi possível calcular o percurso.');
        ultimo = [x.j, Rk, bat, soc0]; planear(x.j, Rk, bat, soc0);
      })
      .catch(function (e) { msg(e.message || 'Não foi possível calcular o percurso.'); })
      .then(function () { bt.disabled = false; bt.textContent = 'Planear viagem'; });
  };

  var ultimo = null;
  // mudar uma opção refaz a viagem sem saltar na página; com "Outro" e sem preço escrito, espera pelo preço
  ['ep-crit', 'ep-op', 'ep-ceme', 'ep-cems', 'ep-cem'].forEach(function (id) { $(id).addEventListener('change', function () {
    if (!ultimo) return;
    if (ceme() == null) { invalidar(); return; }
    SEM_DESCER = true; try { planear.apply(null, ultimo); } finally { SEM_DESCER = false; }
  }); });
  function planear(rota, Rk, bat, soc0) {
    // distância acumulada ao longo da linha
    var L0 = rota.linha, cum = [0];
    for (var i = 1; i < L0.length; i++) cum.push(cum[i - 1] + hav(L0[i - 1][1], L0[i - 1][0], L0[i][1], L0[i][0]));
    var D_ = cum[cum.length - 1] || rota.km;
    if (dcCarro() < 1) {
      var fimSoc = soc0 - D_ / Rk;
      if (fimSoc >= MIN_SOC) desenhar(rota, [], D_, fimSoc, null, '');
      else desenhar(rota, [], D_, 0, 'Este carro não tem carregamento rápido CCS e a viagem precisa de pelo menos uma paragem para carregar. O planeador ainda não contempla carregamentos em corrente alternada.');
      return;
    }
    // amostra da linha (um ponto a cada ~0,5 km)
    var am = [], ult = -1;
    for (i = 0; i < L0.length; i++) if (cum[i] - ult >= 0.5 || i === L0.length - 1) { am.push([L0[i][1], L0[i][0], cum[i], i]); ult = cum[i]; }
    // troços de autoestrada (do serviço de percursos): [índice inicial, índice final] da linha
    var AUTO = Array.isArray(rota.auto) ? rota.auto : null;
    var emAuto = function (k) { return AUTO && AUTO.some(function (t) { return t[0] <= k - 1 && k <= t[1]; }); };
    // em autoestrada só se chega aos postos do lado direito (sentido da marcha); os do outro lado ficam de fora
    function outroLado(p, i0) {
      if (!AUTO || !AUTO.length) return false;
      var best = null, cl = Math.cos(p[0] * Math.PI / 180);
      for (var k = Math.max(1, i0 - 80); k <= Math.min(L0.length - 1, i0 + 80); k++) {
        var ax = L0[k - 1][0] * cl, ay = L0[k - 1][1], bx = L0[k][0] * cl, by = L0[k][1], px = p[1] * cl, py = p[0];
        var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; if (!l2) continue;
        var t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
        var qx = ax + t * dx - px, qy = ay + t * dy - py, d = Math.sqrt(qx * qx + qy * qy) * 111.2;
        if (!best || d < best.d) best = { d: d, k: k, esq: dx * (py - ay) - dy * (px - ax) > 0 };
      }
      return !!(best && best.d < 0.15 && best.esq && emAuto(best.k)); // até 150 m: as áreas de serviço ficam junto à faixa
    }
    var minLa = 90, maxLa = -90, minLo = 180, maxLo = -180;
    am.forEach(function (a) { minLa = Math.min(minLa, a[0]); maxLa = Math.max(maxLa, a[0]); minLo = Math.min(minLo, a[1]); maxLo = Math.max(maxLo, a[1]); });
    var pad = 0.1;
    // postos candidatos perto do percurso (até maxD km da estrada)
    function candidatos(maxD) {
      var cand = [];
      D.p.forEach(function (p) {
        if (p[0] < minLa - pad || p[0] > maxLa + pad || p[1] < minLo - pad || p[1] > maxLo + pad) return;
        var best = null;
        for (var k = 0; k < am.length; k++) { var d = hav(p[0], p[1], am[k][0], am[k][1]); if (d <= maxD && (!best || d < best.d)) best = { d: d, km: am[k][2], i: am[k][3] }; }
        if (!best) return;
        if (outroLado(p, best.i)) return;
        var r = melhorDC(p, bat * (MAX_SOC - MIN_SOC)); if (!r) return;
        cand.push({ p: p, km: best.km, desvio: best.d, ref: r });
      });
      return cand.sort(function (a, b) { return a.km - b.km; });
    }

    var crit = $('ep-crit').value, opSel = $('ep-op').value;
    function procurar(cand) {
      var res, aviso = '';
      // primeiro só com tomadas de estado conhecido; as "sem informação" só entram se não houver alternativa
      SO_CONHECIDOS = true;
      res = otimizar(cand, D_, Rk, bat, soc0, crit, opSel, true);
      if (!res && opSel !== '') { res = otimizar(cand, D_, Rk, bat, soc0, crit, '', true); if (res) aviso = 'Com postos ' + nice(opSel) + ' não dá para fazer a viagem: o planeador usou também outros operadores.'; }
      SO_CONHECIDOS = false;
      if (!res) {
        res = otimizar(cand, D_, Rk, bat, soc0, crit, opSel, true);
        if (!res && opSel !== '') res = otimizar(cand, D_, Rk, bat, soc0, crit, '', true);
        if (res) aviso = 'Para completar a viagem foi preciso usar postos sem informação de estado na MOBI.E: confirma antes de partir que estão a funcionar.';
      }
      if (!res) { res = otimizar(cand, D_, Rk, bat, soc0, crit, '', false); if (res) aviso = 'Para completar a viagem foi preciso usar postos em que falta somar o preço do comercializador.'; }
      return { res: res, aviso: aviso };
    }
    // 1.º: postos até 3 km da estrada, só parar com 50% ou menos; depois alarga, se for preciso
    var tent = [[DESVIO_KM, 0.5, ''], [DESVIO_KM, 0.79, 'Nesta viagem há poucos postos rápidos no caminho: o planeador faz paragens com a bateria acima de metade.'], [10, 0.79, 'Nesta viagem há poucos postos rápidos junto à estrada: algumas paragens ficam a mais de 3 km do percurso.']];
    var res = null, aviso = '', cl = null;
    for (var t = 0; t < tent.length && !res; t++) {
      PARAR_ATE = tent[t][1];
      cl = candidatos(tent[t][0]);
      var x = procurar(cl);
      res = x.res; aviso = [tent[t][2], x.aviso].filter(Boolean).join(' ');
    }
    PARAR_ATE = 0.5;
    CTX = res ? { rota: rota, D_: D_, Rk: Rk, bat: bat, soc0: soc0, cand: cl, aviso: aviso, paragens: res.paragens, manual: 0 } : null;
    if (!res) { desenhar(rota, [], D_, 0, 0, 'Não há postos CCS a funcionar com preço conhecido que permitam fazer esta viagem com estes dados. Aumenta a bateria à partida ou revê a autonomia.'); return; }
    desenhar(rota, res.paragens, D_, res.socFim, null, aviso);
  }

  // ---------- escolha manual de cada posto ----------
  var CTX = null, SEM_DESCER = false;
  // o resto da viagem depois de um posto escolhido pelo leitor (carrega até 80% nesse posto)
  function resto(c) {
    var Rk = CTX.Rk, sub = CTX.cand.filter(function (x) { return x.km > c.km + 0.5; }).map(function (x) { return { p: x.p, km: x.km - c.km, desvio: x.desvio, ref: x.ref, o: x }; });
    var D2 = CTX.D_ - c.km, s0 = MAX_SOC - c.desvio / Rk, crit = $('ep-crit').value, op = $('ep-op').value, r = null;
    var tent = [[true, 0.5, op], [true, 0.79, op], [false, 0.79, op], [false, 0.79, '']];
    for (var t = 0; t < tent.length && !r; t++) { SO_CONHECIDOS = tent[t][0]; PARAR_ATE = tent[t][1]; r = otimizar(sub, D2, Rk, CTX.bat, s0, crit, tent[t][2], true); }
    SO_CONHECIDOS = false; PARAR_ATE = 0.5;
    if (r) r.paragens.forEach(function (s) { s.c = s.c.o; });
    return r;
  }
  var somaP = function (P) { return P.reduce(function (a, s) { return a + (s.r ? s.r.tot : 0); }, 0); };
  var tempoP = function (P) { return P.reduce(function (a, s) { return a + (s.r ? s.r.min : 0); }, 0); };
  function alternativas(i) {
    var P = CTX.paragens, prev = i ? P[i - 1] : null, Rk = CTX.Rk, bat = CTX.bat, crit = $('ep-crit').value;
    var pk = prev ? prev.c.km : 0, ps = prev ? MAX_SOC : CTX.soc0, pd = prev ? prev.c.desvio : 0, l = [];
    CTX.cand.forEach(function (c) {
      if (c.km <= pk + 0.5 || c.p === P[i].c.p) return;
      var sa = ps - (c.km - pk + pd + c.desvio) / Rk;
      if (sa < MIN_SOC || sa > MAX_SOC - 0.05) return;
      var E = (MAX_SOC - sa) * bat, r = melhorDC(c.p, E);
      if (!r || !r.ok) return;
      l.push({ c: c, sa: sa, E: E, r: r, k: crit === 'rapido' ? r.min / E : r.tot / E });
    });
    l.sort(function (a, b) { return a.k - b.k; });
    var base = { tot: somaP(P), min: tempoP(P) }, out = [];
    for (var j = 0; j < l.length && out.length < 12 && j < 30; j++) {
      var a = l[j], rs = resto(a.c);
      if (!rs) continue;
      var nova = P.slice(0, i).concat([{ c: a.c, chega: a.sa, sai: MAX_SOC, E: a.E, r: a.r }]).concat(rs.paragens);
      out.push({ par: nova, socFim: rs.socFim, a: a, tot: somaP(nova), min: tempoP(nova), n: nova.length });
    }
    out.sort(function (x, y) { return crit === 'rapido' ? x.min - y.min : x.tot - y.tot; });
    // o mesmo local com vários postos (mesmo operador, a menos de 300 m, como as áreas de serviço dos dois lados da autoestrada) aparece uma só vez; o posto atual sai da lista
    var vistos = [P[i].c.p];
    out = out.filter(function (o) {
      var p = o.a.c.p;
      if (vistos.some(function (q) { return q[2] === p[2] && hav(q[0], q[1], p[0], p[1]) < 0.3; })) return false;
      vistos.push(p); return true;
    });
    return { base: base, lista: out.slice(0, 8) };
  }
  function mostrarAlt(i, li) {
    var aberto = $('ep-res').querySelector('.ep-alt');
    if (aberto) { var era = +aberto.dataset.i; aberto.parentNode.removeChild(aberto); if (era === i) return; }
    var x = alternativas(i), d = document.createElement('li');
    d.className = 'ep-alt'; d.dataset.i = i;
    if (!x.lista.length) d.innerHTML = '<p class="ep-note" style="margin:0">Não há outros postos rápidos com preço que deem para fazer esta parte da viagem.</p>';
    else d.innerHTML = '<p class="ep-note" style="margin:0 0 6px">Escolhe outro posto para a paragem ' + (i + 1) + '. O planeador refaz o resto da viagem a partir dele.</p>' +
      x.lista.map(function (o, k) {
        var p = o.a.c.p, r = o.a.r, dif = o.tot - x.base.tot, dm = Math.round(o.min - x.base.min);
        return '<button type="button" data-k="' + k + '"><b>' + esc(nice(D.ops[p[2]])) + ', ' + esc(D.mun[p[3]]) + '</b>' +
          '<small>Km ' + Math.round(o.a.c.km) + (o.a.c.desvio > 0.5 ? ' (a ' + o.a.c.desvio.toFixed(1).replace('.', ',') + ' km)' : '') + ' · chegas com ' + Math.round(o.a.sa * 100) + '% · ' + Math.round(r.kw) + ' kW · ' + (r.tm[3] === 3 ? 'estado desconhecido' : EST[r.tm[3]]) + '</small>' +
          '<small>' + eur(r.tot) + ' nesta paragem · viagem ' + eur(o.tot) + ' (' + (Math.abs(dif) < 0.005 ? 'igual' : (dif > 0 ? '+' : '−') + eur(Math.abs(dif))) + (dm ? ', ' + (dm > 0 ? '+' : '−') + Math.abs(dm) + ' min a carregar' : '') + ')' + (o.n !== x.base.n ? ' · ' + o.n + (o.n === 1 ? ' paragem' : ' paragens') : '') + '</small></button>';
      }).join('');
    li.parentNode.insertBefore(d, li.nextSibling);
    Array.prototype.forEach.call(d.querySelectorAll('button[data-k]'), function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var o = x.lista[+b.dataset.k];
        CTX.paragens = o.par; CTX.manual++;
        SEM_DESCER = true;
        desenhar(CTX.rota, o.par, CTX.D_, o.socFim, null, [CTX.aviso, 'Escolheste postos à mão: o custo e os tempos já contam com a tua escolha.'].filter(Boolean).join(' '));
        SEM_DESCER = false;
        try { if (window.gtag) gtag('event', 'ferramenta_evmag', { ferramenta: 'planeador', acao: 'trocar_posto', modelo_a: $('ep-car').value || 'outro' }); } catch (e2) {}
      };
    });
  }

  // Escolhe as paragens que minimizam o critério (programação dinâmica sobre os postos ao longo do percurso).
  // crit: 'barato' (custo total), 'rapido' (tempo de carga + paragem + desvio), operador opcional.
  function otimizar(cand, D_, Rk, bat, soc0, crit, opSel, soOk) {
    var C = cand.filter(function (c) { return (!opSel || D.ops[c.p[2]] === opSel); });
    var N = C.length, INF = 1e18;
    var peso = function (r, desvio) {
      if (!r || (soOk && !r.ok)) return INF;
      if (crit === 'rapido') return r.min + 6 + desvio * 2 / 40 * 60 + r.tot * 0.2; // em empate de tempo, o mais barato
      return r.tot + 1; // cada paragem conta como 1 € a mais, para não multiplicar paragens
    };
    var cache = {};
    var carga = function (j, E) { var k = j + ':' + Math.round(E * 2); if (!(k in cache)) cache[k] = melhorDC(C[j].p, E); return cache[k]; };
    // nó -1 = partida; best[j] = melhor valor até sair de j com MAX_SOC
    var best = new Array(N).fill(INF), prev = new Array(N).fill(-2), arr = new Array(N).fill(0);
    var dvDe = function (i) { return i < 0 ? 0 : C[i].desvio; };
    var kmDe = function (i) { return i < 0 ? 0 : C[i].km; }, socDe = function (i) { return i < 0 ? soc0 : MAX_SOC; }, valDe = function (i) { return i < 0 ? 0 : best[i]; };
    for (var j = 0; j < N; j++) {
      for (var i = -1; i < j; i++) {
        if (i >= 0 && best[i] >= INF) continue;
        var sa = socDe(i) - (C[j].km - kmDe(i) + dvDe(i) + C[j].desvio) / Rk; // conta a ida e a volta à estrada
        if (sa < MIN_SOC || sa > PARAR_ATE) continue; // por regra, só se para quando a bateria já desceu a metade ou menos
        var r = carga(j, (MAX_SOC - sa) * bat), w = peso(r, C[j].desvio);
        if (w >= INF) continue;
        var v = valDe(i) + w;
        if (v < best[j]) { best[j] = v; prev[j] = i; arr[j] = sa; }
      }
    }
    // fim: ou chega diretamente, ou faz uma última paragem, também até 80%
    var fim = { v: INF };
    for (i = -1; i < N; i++) {
      if (i >= 0 && best[i] >= INF) continue;
      if (socDe(i) - (D_ - kmDe(i) + dvDe(i)) / Rk >= MIN_SOC) { if (valDe(i) < fim.v) fim = { v: valDe(i), i: i, j: null }; continue; }
      for (j = i + 1; j < N; j++) {
        var sa2 = socDe(i) - (C[j].km - kmDe(i) + dvDe(i) + C[j].desvio) / Rk;
        if (sa2 < MIN_SOC) break;
        if (sa2 > PARAR_ATE) continue;
        var alvo = (D_ - C[j].km + C[j].desvio) / Rk + MIN_SOC; if (alvo > MAX_SOC) continue;
        alvo = MAX_SOC; // a última carga também vai até 80%
        var E2 = (alvo - sa2) * bat, r2 = carga(j, E2), w2 = peso(r2, C[j].desvio);
        if (w2 >= INF) continue;
        if (valDe(i) + w2 < fim.v) fim = { v: valDe(i) + w2, i: i, j: j, sa: sa2, alvo: alvo, E: E2, r: r2 };
      }
    }
    if (fim.v >= INF) return null;
    var par = [];
    if (fim.j != null) par.push({ c: C[fim.j], chega: fim.sa, sai: fim.alvo, E: fim.E, r: fim.r });
    for (var k = fim.i; k >= 0; k = prev[k]) {
      var Ek = (MAX_SOC - arr[k]) * bat;
      par.push({ c: C[k], chega: arr[k], sai: MAX_SOC, E: Ek, r: carga(k, Ek) });
    }
    par.reverse();
    var ult = par.length ? par[par.length - 1] : null;
    var socFim = ult ? ult.sai - (D_ - ult.c.km + ult.c.desvio) / Rk : soc0 - D_ / Rk;
    return { paragens: par, socFim: socFim };
  }


  // Apple Maps: URLs unificados (iOS 18.4, macOS 15.4 e posteriores), com uma paragem por cada parâmetro waypoint
  function amaps(paragens) {
    var ll = function (x) { return x.lat + ',' + x.lng; };
    return 'https://maps.apple.com/directions?source=' + encodeURIComponent(ll(A)) + '&destination=' + encodeURIComponent(ll(B)) +
      paragens.map(function (s) { return '&waypoint=' + encodeURIComponent(s.c.p[0] + ',' + s.c.p[1]); }).join('') + '&mode=driving';
  }
  // Waze não aceita paragens intermédias numa ligação: uma ligação por etapa
  function waze(lat, lng) { return 'https://waze.com/ul?ll=' + lat + ',' + lng + '&navigate=yes&utm_source=evmag.pt'; }
  function gmaps(paragens) {
    var ll = function (x) { return x.lat + ',' + x.lng; };
    var w = paragens.slice(0, 9).map(function (s) { return s.c.p[0] + ',' + s.c.p[1]; }).join('|');
    return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=' + encodeURIComponent(ll(A)) + '&destination=' + encodeURIComponent(ll(B)) + (w ? '&waypoints=' + encodeURIComponent(w) : '');
  }

  function desenhar(rota, paragens, D_, socFim, falha, aviso) {
    rotaAtual = rota; camRota.clearLayers();
    var linha = L.polyline(rota.linha.map(function (c) { return [c[1], c[0]]; }), { color: '#0F172A', weight: 5, opacity: 0.85 }).addTo(camRota);
    L.circleMarker([A.lat, A.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#0F172A', fillOpacity: 1 }).bindTooltip('Partida').addTo(camRota);
    L.circleMarker([B.lat, B.lng], { radius: 8, color: '#fff', weight: 3, fillColor: G, fillOpacity: 1 }).bindTooltip('Destino').addTo(camRota);
    paragens.forEach(function (s, i) {
      var ic = L.divIcon({ className: '', html: '<div style="width:30px;height:30px;border-radius:50%;background:#fff;border:3px solid ' + G + ';display:grid;place-items:center;font:800 14px Montserrat,Inter,sans-serif;color:#0F172A;box-shadow:0 2px 10px #0006">' + (i + 1) + '</div>', iconSize: [30, 30], iconAnchor: [15, 15] });
      s.mk = L.marker([s.c.p[0], s.c.p[1]], { icon: ic }).bindPopup(popup(s.c.p)).addTo(camRota);
    });
    mapa.fitBounds(linha.getBounds(), { padding: [30, 30] });

    var total = 0, falta = false, tempoCarga = 0;
    paragens.forEach(function (s) { if (s.r) { if (s.r.ok) total += s.r.tot; else falta = true; tempoCarga += s.r.min; } });
    var h = '<div class="ep-kpi">' +
      '<div><b>' + km(D_) + '</b><span>distância</span></div>' +
      '<div><b>' + hm(rota.minutos + tempoCarga) + '</b><span>tempo total, com ' + hm(rota.minutos) + ' a conduzir</span></div>' +
      '<div><b>' + paragens.length + '</b><span>' + (paragens.length === 1 ? 'paragem para carregar' : 'paragens para carregar') + '</span></div>' +
      '<div class="ep-c"><b>' + eur(total) + (falta ? ' +' : '') + '</b><span>custo das cargas</span></div></div>';
    if (falha) h += '<p class="ep-msg" style="display:block">' + esc(falha) + '</p>';
    if (aviso) h += '<p class="ep-msg" style="display:block;background:#F2B23322;color:#ffe3a8">' + esc(aviso) + '</p>';
    var cr = $('ep-crit').value, op = $('ep-op').value, cal = [];
    cal.push('Paragens escolhidas para ' + (cr === 'rapido' ? 'perder menos tempo a carregar' : 'gastar menos') + (op ? ', em postos ' + esc(nice(op)) : '') + '. Chegas a cada paragem com pelo menos 20% e carregas até 80%.');
    h += '<ol class="ep-st">' + paragens.map(function (s, i) {
      var p = s.c.p, r = s.r;
      return '<li data-i="' + i + '"><span class="ep-n">' + (i + 1) + '</span><span><b>' + esc(nice(D.ops[p[2]])) + ', ' + esc(D.mun[p[3]]) + '</b>' +
        '<small>Km ' + Math.round(s.c.km) + (s.c.desvio > 0.5 ? ' (a ' + s.c.desvio.toFixed(1).replace('.', ',') + ' km da estrada)' : '') + ' · chegas com ' + Math.round(s.chega * 100) + '%, carregas até ' + Math.round(s.sai * 100) + '%</small>' +
        '<small>' + Math.round(s.E) + ' kWh' + (r ? ' · cerca de ' + Math.round(r.min) + ' min · posto de ' + Math.round(r.kw) + ' kW · ' + (r.tm[3] === 3 ? '<span style="color:#F2B233">estado desconhecido</span>' : EST[r.tm[3]]) : '') + '</small>' +
        '<button type="button" class="ep-troca" data-t="' + i + '">Trocar posto</button></span>' +
        '<span class="ep-p">' + (r ? eur(r.tot) + (r.ok ? '' : '*') : '—') + '</span></li>';
    }).join('') + '</ol>';
    var cartao = CEMES[+$('ep-cem').value] || {};
    h += '<p class="ep-note">Chegas ao destino com cerca de ' + Math.max(0, Math.round(socFim * 100)) + '% de bateria' + (paragens.length ? '. Preços com o cartão ' + esc(cartao.k != null ? cartao.n : 'que indicaste') + ' e IVA' : '') + '.' + (falta ? ' * Falta somar a energia do teu cartão nestes postos: escreve o preço por kWh do teu cartão.' : '') + '</p>';
    if (paragens.length) cal.push('Tempo a carregar: cerca de ' + hm(tempoCarga) + '.');
    if (paragens.length) cal.push('Estado das tomadas na última leitura da MOBI.E (' + esc(new Date(D.nap).toLocaleString('pt-PT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })) + '). A disponibilidade pode mudar até chegares.');
    var aoMin = paragens.filter(function (s) { return s.r && !s.r.tudo && s.r.t && s.r.t[1] > 0; });
    if (aoMin.length) cal.push((aoMin.length === 1 && paragens.length > 1 ? 'Um dos postos cobra' : (aoMin.length === 1 ? 'O posto cobra' : 'Há postos que cobram')) + ' ao minuto: o custo conta com o carro a carregar, em média, a 75% da potência do posto ou do carro (a mais baixa). Com frio ou com a bateria mais cheia, o carro carrega mais devagar e pagas mais.');
    if (paragens.length && tudoInc()) cal.push('Custo de cada carga: o preço único da myAtlante nos postos rápidos, ' + f4(tudoInc()).slice(0, 4) + ' €/kWh, que já inclui o preço do posto, as taxas e o IVA.');
    else if (paragens.length) cal.push('Custo de cada carga: preço do posto publicado pela MOBI.E, mais a energia e a ativação do cartão, mais o IEC, com IVA. A app do teu cartão pode mostrar descontos que aqui não entram.');
    cal.push('A ligação do Apple Maps com paragens funciona no iOS 18.4 e no macOS 15.4 ou posteriores.' + (paragens.length > 9 ? ' O Google Maps só recebe as primeiras 9 paragens.' : ''));
    var calHtml = '<details class="ep-calc"><summary>Como calculámos</summary>' + cal.map(function (t) { return '<p class="ep-note">' + t + '</p>'; }).join('') + '</details>';
    h += '<p class="ep-note" style="margin:14px 0 0;color:#e8edf5;font-weight:600">Enviar a viagem para o telemóvel</p>';
    h += '<div class="ep-act" style="margin-top:8px"><a class="ep-btn ep-pri" target="_blank" rel="noopener" href="' + gmaps(paragens) + '">Google Maps</a>' +
      '<a class="ep-btn ep-pri" target="_blank" rel="noopener" href="' + amaps(paragens) + '">Apple Maps</a></div>';
    h += '<p class="ep-note" style="margin:12px 0 0">Waze: uma etapa de cada vez (o Waze não aceita paragens). Depois de carregar, volta aqui e abre a seguinte.</p>';
    h += '<div class="ep-act" style="margin-top:8px">' + paragens.map(function (s, i) { return '<a class="ep-btn" target="_blank" rel="noopener" href="' + waze(s.c.p[0], s.c.p[1]) + '">Waze: paragem ' + (i + 1) + '</a>'; }).join('') +
      '<a class="ep-btn" target="_blank" rel="noopener" href="' + waze(B.lat, B.lng) + '">Waze: destino</a></div>';
    h += calHtml;
    $('ep-res').innerHTML = h;
    guardar(true);
    if (!SEM_DESCER) try { var y = $('ep-res').getBoundingClientRect().top; if (y > window.innerHeight * 0.6 || y < 0) $('ep-res').scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    Array.prototype.forEach.call($('ep-res').querySelectorAll('li[data-i]'), function (li) {
      li.onclick = function () { var s = paragens[+li.dataset.i]; mapa.setView([s.c.p[0], s.c.p[1]], 14); s.mk.openPopup(); };
      var bt = li.querySelector('.ep-troca');
      if (bt) bt.onclick = function (e) { e.stopPropagation(); if (CTX) mostrarAlt(+li.dataset.i, li); };
    });
    if (CTX && CTX.manual && paragens === CTX.paragens) {
      var rp = document.createElement('button'); rp.type = 'button'; rp.className = 'ep-btn'; rp.style.marginTop = '10px'; rp.textContent = 'Repor a escolha do planeador';
      rp.onclick = function () { if (ultimo) planear(ultimo[0], ultimo[1], ultimo[2], ultimo[3]); };
      var ol = $('ep-res').querySelector('ol.ep-st'); if (ol) ol.parentNode.insertBefore(rp, ol.nextSibling);
    }
    try { if (window.gtag) gtag('event', 'ferramenta_evmag', { ferramenta: 'planeador', acao: 'planear', modelo_a: $('ep-car').value || 'outro' }); } catch (e) {}
  }
})();
