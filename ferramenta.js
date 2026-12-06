// EVMag · Fiabilidade da rede de carregamento · código da ferramenta
// Publicado em https://jormontez-bit.github.io/evmag-fiabilidade/ferramenta.js pelo recolhedor.
(function () {
  'use strict';
  var DADOS = 'https://jormontez-bit.github.io/evmag-fiabilidade/';
  var root = document.getElementById('evf');
  if (!root || root.dataset.iniciado) return;
  root.dataset.iniciado = '1';

  // cabeçalho com o nome da ferramenta (injetado aqui para não depender do bloco do WordPress)
  if (!document.getElementById('evf-cab')) {
    var cab = document.createElement('header'); cab.id = 'evf-cab';
    cab.innerHTML = '<p class="evf-cab-e">Ferramenta EVMag</p><h2 class="evf-cab-t">Monitor dos Postos de Carregamento</h2>' +
      '<p class="evf-cab-l">O estado de cada tomada da rede pública, verificado de 30 em 30 minutos, e a fiabilidade de cada posto nos últimos 30 dias.</p>';
    root.insertBefore(cab, root.firstChild);
    var stc = document.createElement('style'); stc.id = 'evf-css-cab';
    stc.textContent = '#evf #evf-cab{border-left:5px solid #02B169;padding:2px 0 2px 16px;margin:0 0 18px}' +
      '#evf .evf-cab-e{margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#02B169}' +
      '#evf .evf-cab-t{margin:0;font-family:Inter,system-ui,sans-serif;font-size:clamp(24px,4vw,32px);line-height:1.15;font-weight:800;letter-spacing:-.02em;color:#0F172A}' +
      '#evf .evf-cab-l{margin:6px 0 0;font-size:15px;line-height:1.45;color:#475569;max-width:640px}';
    document.head.appendChild(stc);
  }

  // ---------- utilitários ----------
  var NF = new Intl.NumberFormat('de-DE');
  var NF1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  function n(x) { return x == null ? '' : NF.format(x); }
  function p(x) { return x == null ? 'sem dados' : NF1.format(x) + '%'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function norm(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  function getJSON(u) { return fetch(DADOS + u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  var DIA = 864e5;
  function dias(desde) { return Math.floor((Date.now() - new Date(desde).getTime()) / DIA); }
  function haQuanto(iso) {
    var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 2) return 'há instantes';
    if (m < 60) return 'há ' + m + ' minutos';
    var h = Math.round(m / 60); if (h < 24) return 'há ' + h + (h === 1 ? ' hora' : ' horas');
    var d = Math.round(h / 24); return 'há ' + d + (d === 1 ? ' dia' : ' dias');
  }
  function dataCurta(iso) { return new Date(iso).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', timeZone: 'Europe/Lisbon' }); }
  function textoParado(desde, inicio) {
    var d = dias(desde);
    if (inicio) return d < 1 ? 'Parado desde o início do registo' : 'Parado há pelo menos ' + d + (d === 1 ? ' dia' : ' dias');
    if (d < 1) return 'Parado desde ' + new Date(desde).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
    return 'Parado há ' + d + (d === 1 ? ' dia' : ' dias');
  }
  function janelaTxt(pre) { var d = Math.min(30, R.historico.diasNaJanela); return d <= 1 ? (pre === 'nos' ? 'no último dia' : 'do último dia') : pre + ' últimos ' + d + ' dias'; }
  var ESTADO = { D: 'disponível', C: 'a carregar', A: 'avariada', I: 'avariada', B: 'bloqueada', U: 'sem informação' };
  var LEIT_MIN = 48; // cerca de um dia de verificações
  function origem() { var m = location.search.match(/[?&]de=([^&]+)/); return m ? decodeURIComponent(m[1]) : (document.referrer.indexOf(location.host) > -1 ? 'interno' : (document.referrer ? 'externo' : 'direto')); }
  function evento(acao, concelho) { try { if (window.gtag) window.gtag('event', 'ferramenta_evmag', { ferramenta: 'fiabilidade', acao: acao, modelo_a: concelho || '', origem: origem() }); } catch (e) {} }

  // ---------- tabelas ----------
  function tabela(cols, linhas, nota) {
    return '<div class="evf-tb"><div class="evf-scroll"><table class="evf-tabela evf-t2"><thead><tr>' +
      cols.map(function (c) { return typeof c === 'string' ? '<th' + (c === '#' ? ' class="evf-rank"' : '') + '>' + esc(c) + '</th>' : '<th class="' + c.c + '">' + esc(c.t) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + linhas + '</tbody></table></div></div>' + (nota ? '<div class="evf-sub evf-nota">' + esc(nota) + '</div>' : '');
  }
  function nomeOp(t) {
    t = String(t || '');
    if (t.length > 4 && t === t.toUpperCase() && /[A-Z]/.test(t)) return t.toLowerCase().replace(/(^|[\s\-\/])([a-zà-ú])/g, function (m, a, b) { return a + b.toUpperCase(); });
    return t;
  }
  function nome(principal, sub, html) { return '<div class="evf-nm">' + (html ? principal : esc(principal)) + '</div>' + (sub ? '<div class="evf-nm-s">' + sub + '</div>' : ''); }
  function nivel(v, ref) { if (v == null || ref == null) return ''; if (v <= ref * 0.85) return 'b'; if (v < ref * 1.3) return 'm'; return 'a'; }
  function barra(v, max, ref) {
    if (v == null) return '<span class="evf-sub">sem dados</span>';
    var w = Math.max(3, Math.min(100, v / max * 100));
    var refPos = ref != null ? Math.min(100, ref / max * 100) : null;
    return '<div class="evf-bc"><b>' + p(v) + '</b><span class="evf-bt">' + (refPos != null ? '<i class="evf-ref" style="left:' + refPos + '%"></i>' : '') + '<span class="evf-bf ' + nivel(v, ref) + '" style="width:' + w + '%"></span></span></div>';
  }
  function cobPill(c) {
    if (c == null) return '';
    var cl = c >= 95 ? 'ok' : c >= 90 ? 'cin' : 'par';
    return '<span class="evf-pill ' + cl + '"' + (c < 90 ? ' title="O operador não comunica o estado de parte das tomadas"' : '') + '>' + Math.round(c) + '%' + (c < 90 ? ' ⚠' : '') + '</span>';
  }
  (function estilos() {
    if (document.getElementById('evf-css-t2')) return;
    var st = document.createElement('style'); st.id = 'evf-css-t2';
    st.textContent = [
      '#evf .evf-tb{border:1px solid var(--bd);border-radius:14px;background:#fff;overflow:hidden;box-shadow:0 1px 2px rgba(15,23,42,.04)}',
      '#evf .evf-t2{border-collapse:separate;border-spacing:0;width:100%;font-size:14px}',
      '#evf .evf-t2 th{background:#F8FAFC;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--mut);padding:10px 12px;border-bottom:1px solid var(--bd);white-space:nowrap}',
      '#evf .evf-t2 td{padding:11px 12px;border-bottom:1px solid #EEF2F6;vertical-align:middle}',
      '#evf .evf-t2 th,#evf .evf-t2 td{border-left:0 !important;border-right:0 !important;border-top:0 !important}',
      '#evf .evf-t2,#evf .evf-t2 tr{border:0 !important;margin:0}',
      '#evf .evf-t2 tbody tr:last-child td{border-bottom:0}',
      '#evf .evf-t2 tbody tr:hover td{background:#F8FAFC}',
      '#evf .evf-t2 .evf-rank{width:34px;text-align:center;color:#94A3B8;font-weight:700;font-variant-numeric:tabular-nums;padding-right:0}',
      '#evf .evf-nm{font-weight:700;line-height:1.3}',
      '#evf .evf-nm a.evf-c{font-weight:700}',
      '#evf .evf-nm-s{font-size:12.5px;color:var(--mut);margin-top:2px;line-height:1.35}',
      '#evf .evf-nm-s a.evf-c{font-weight:600;color:#334155}',
      '#evf .evf-mau-t{color:var(--mau);font-weight:600}',
      '#evf .evf-bc{display:flex;align-items:center;justify-content:flex-end;gap:10px}',
      '#evf .evf-bc b{font-variant-numeric:tabular-nums;min-width:44px;text-align:right}',
      '#evf .evf-bt{position:relative;display:block;width:88px;height:8px;border-radius:4px;background:#EEF2F6;flex:0 0 auto}',
      '#evf .evf-bf{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:#94A3B8}',
      '#evf .evf-bf.b{background:var(--ok)}#evf .evf-bf.m{background:#F59E0B}#evf .evf-bf.a{background:var(--mau)}',
      '#evf .evf-ref{position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:#0F172A;opacity:.35;z-index:1;border-radius:1px}',
      '#evf .evf-h-sub{margin:-4px 0 10px}',
      '#evf .evf-nota{margin:8px 2px 0}',
      '#evf .evf-chips{display:flex;flex-wrap:wrap;gap:6px}',
      '#evf .evf-chip{display:inline-flex;gap:6px;align-items:center;padding:5px 10px;border-radius:999px;background:var(--maubg);color:var(--mau);font-weight:600;font-size:13.5px;cursor:pointer;text-decoration:none}',
      '#evf .evf-chip span{font-weight:500;opacity:.75;font-size:12px}',
      '@media (max-width:560px){#evf .evf-opc{display:none}#evf .evf-bt{width:40px}#evf .evf-bc{gap:6px}#evf .evf-bc b{min-width:0}#evf .evf-t2 td,#evf .evf-t2 th{padding-left:7px;padding-right:7px}#evf .evf-t2 th,#evf .evf-tabela.evf-t2 th.n{white-space:normal;font-size:10.5px;line-height:1.25;vertical-align:bottom}#evf .evf-t2{font-size:13.5px}}'
    ].join('\n');
    document.head.appendChild(st);
  })();

  var R = null, atual = null, mapa = null, camada = null, marcadores = {};

  // ---------- classificação de um posto ----------
  function classe(pt) {
    var c = pt.tom.map(function (t) { return t[3]; });
    var conhecidas = c.filter(function (x) { return x !== 'U'; });
    if (!conhecidas.length) return 'cin';
    if (pt.parado) return 'mau';
    if (c.some(function (x) { return x === 'A' || x === 'I'; })) return 'par';
    return 'ok';
  }
  var COR = { ok: '#02B169', par: '#F59E0B', mau: '#9F1239', cin: '#94A3B8' };

  // ---------- topo nacional ----------
  function kpis() {
    var N = R.nacional;
    $('evf-kpis').innerHTML =
      kpi(n(N.tomadas), 'tomadas na rede pública, ' + n(N.postos) + ' postos') +
      kpi(p(N.pctAgora), 'das tomadas avariadas agora (' + n(N.avariadas) + ')') +
      kpi(p(R.tipo2.pctAgora), 'das tomadas Tipo 2 avariadas') +
      kpi(p(R.ccs2.pctAgora), 'das tomadas CCS2 avariadas') +
      kpi(n(N.postosParados), 'postos com todas as tomadas avariadas');
    var min = (Date.now() - new Date(R.atualizado).getTime()) / 60000;
    var hora = function (iso) { return new Date(iso).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' }); };
    var minVer = R.verificadoEm ? (Date.now() - new Date(R.verificadoEm).getTime()) / 60000 : null;
    $('evf-atual').textContent = 'Fonte: Ponto de Acesso Nacional (MOBI.E). Tratamento: EVMag. Dados publicados pelo portal às ' + hora(R.atualizado) + ' (' + haQuanto(R.atualizado) + ')' + (R.verificadoEm ? '; última verificação do EVMag às ' + hora(R.verificadoEm) : '') + '.';
    if (min > 90) {
      $('evf-atraso').hidden = false;
      $('evf-atraso').textContent = (minVer != null && minVer <= 60)
        // o EVMag continua a verificar, é o portal que não publica dados novos
        ? 'O portal oficial não publica dados novos desde as ' + hora(R.atualizado) + ' (' + haQuanto(R.atualizado) + '). O EVMag verifica de 30 em 30 minutos; o estado dos postos mostrado é o da última publicação do portal e pode ter mudado entretanto.'
        : 'Atenção: os dados não são atualizados ' + haQuanto(R.atualizado) + '. O estado dos postos pode ter mudado entretanto.';
    }
    $('evf-hist').textContent = 'Dados atualizados ' + haQuanto(R.atualizado) + '. Histórico recolhido desde ' + dataCurta(R.historico.desde) + ' (' + R.historico.diasNaJanela + (R.historico.diasNaJanela === 1 ? ' dia' : ' dias') + ' na janela de 30).';
  }
  function kpi(v, t) { return '<div class="evf-kpi"><b>' + v + '</b><span>' + esc(t) + '</span></div>'; }

  // ---------- concelho ----------
  function porSlug(s) { for (var i = 0; i < R.concelhos.length; i++) if (R.concelhos[i].s === s) return R.concelhos[i]; return null; }
  function procurar(txt) {
    var q = norm(txt); if (!q) return null;
    var exato = R.concelhos.filter(function (c) { return norm(c.n) === q; })[0];
    if (exato) return exato;
    var inicio = R.concelhos.filter(function (c) { return norm(c.n).indexOf(q) === 0; });
    return inicio.length === 1 ? inicio[0] : null;
  }
  function abrirConcelho(slug, origemAcao) {
    var c = porSlug(slug); if (!c) return;
    $('evf-q').value = c.n;
    $('evf-c').innerHTML = '<p class="evf-sub">A carregar ' + esc(c.n) + '…</p>';
    getJSON('concelho/' + slug + '.json').then(function (d) {
      atual = d; desenharConcelho();
      try { var u = new URL(location.href); u.searchParams.set('concelho', slug); history.replaceState(null, '', u); } catch (e) {}
      evento(origemAcao || 'escolher', slug);
    }).catch(function () { $('evf-c').innerHTML = '<p class="evf-aviso">Não foi possível carregar este concelho. Tenta de novo daqui a pouco.</p>'; });
  }

  function frase(d) {
    var hist = R.historico.diasNaJanela >= 2;
    var nac = hist && R.nacional.pct30 != null ? R.nacional.pct30 : R.nacional.pctAgora;
    var loc = hist && d.total.pct30 != null ? d.total.pct30 : d.total.pctAgora;
    var janela = hist && d.total.pct30 != null ? janelaTxt('nos') : 'agora';
    if (loc == null || d.total.semInfo === d.total.tomadas) return 'Nenhum operador comunica o estado das tomadas deste concelho.';
    if (d.total.tomadas < 10) return 'Concelho com poucas tomadas: ' + p(loc) + ' avariadas ' + janela + '. Com tão poucas, uma só avaria pesa muito.';
    var dif = loc - nac;
    var comp = Math.abs(dif) < 1 ? 'em linha com a média nacional' : (dif > 0 ? 'acima da média nacional' : 'abaixo da média nacional');
    var cob = d.total.cobertura;
    return p(loc) + ' das tomadas avariadas ' + janela + ', ' + comp + ' (' + p(nac) + ').' + (cob != null && cob < 90 ? ' Atenção: os operadores só comunicam o estado de ' + p(cob) + ' das tomadas deste concelho.' : '');
  }

  function desenharConcelho() {
    var d = atual;
    var parados = d.postos.filter(function (x) { return x.parado; }).length;
    var html = '<h3 class="evf-h">' + esc(d.nome) + '</h3><div class="evf-sub">' + esc(d.regiao || '') + '</div>' +
      '<p class="evf-frase">' + esc(frase(d)) + '</p>' +
      '<div class="evf-kpis">' +
      kpi(n(d.postos.length), parados ? 'postos, ' + n(parados) + (parados === 1 ? ' parado' : ' parados') : 'postos, nenhum totalmente parado') +
      kpi(n(d.tipo2.tomadas), 'tomadas Tipo 2, ' + (d.tipo2.tomadas ? p(d.tipo2.pctAgora) + ' avariadas' : 'nenhuma')) +
      kpi(n(d.ccs2.tomadas), 'tomadas CCS2, ' + (d.ccs2.tomadas ? p(d.ccs2.pctAgora) + ' avariadas' : 'nenhuma')) +
      '</div>' +
      '<div class="evf-map" id="evf-map" role="img" aria-label="Mapa dos postos de ' + esc(d.nome) + '"></div>' +
      '<div class="evf-legenda"><span><i style="background:#02B169"></i>a funcionar</span><span><i style="background:#F59E0B"></i>com tomadas avariadas</span><span><i style="background:#9F1239"></i>parado</span><span><i style="background:#94A3B8"></i>sem informação</span></div>' +
      '<div class="evf-filtros">' +
      '<select id="evf-f-tipo" aria-label="Tipo de tomada"><option value="">Todas as tomadas</option><option value="Tipo 2">Tipo 2</option><option value="CCS2">CCS2</option></select>' +
      '<select id="evf-f-ord" aria-label="Ordenar"><option value="pot">Mais potentes primeiro</option><option value="mau">Menos fiáveis primeiro</option><option value="bom">Mais fiáveis primeiro</option></select>' +
      '<label><input type="checkbox" id="evf-f-rap"> Só 50 kW ou mais</label>' +
      '<label><input type="checkbox" id="evf-f-prob"> Só com avarias</label>' +
      '</div><div class="evf-sub" id="evf-conta"></div><div class="evf-lista" id="evf-lista"></div>' +
      '<h4 class="evf-h">Operadores em ' + esc(d.nome) + '</h4><div class="evf-scroll" id="evf-ops"></div>';
    $('evf-c').innerHTML = html;
    ['evf-f-tipo', 'evf-f-ord', 'evf-f-rap', 'evf-f-prob'].forEach(function (id) { $(id).addEventListener('change', desenharLista); });
    desenharLista();
    desenharOperadoresConcelho();
    carregarMapa(desenharMapa);
  }

  function filtrados() {
    var tipo = $('evf-f-tipo').value, rap = $('evf-f-rap').checked, prob = $('evf-f-prob').checked, ord = $('evf-f-ord').value;
    var l = atual.postos.filter(function (x) {
      if (tipo && !x.tom.some(function (t) { return t[1] === tipo; })) return false;
      if (rap && !(x.kw >= 50)) return false;
      if (prob && !x.tom.some(function (t) { return t[3] === 'A' || t[3] === 'I'; })) return false;
      return true;
    });
    function f(x) { return x.f.leituras >= LEIT_MIN && x.f.pct30 != null ? x.f.pct30 : -1; }
    if (ord === 'mau') l.sort(function (a, b) { return (b.parado ? 1 : 0) - (a.parado ? 1 : 0) || f(b) - f(a); });
    else if (ord === 'bom') l.sort(function (a, b) { var fa = f(a), fb = f(b); if (fa < 0) fa = 999; if (fb < 0) fb = 999; return fa - fb || (b.kw || 0) - (a.kw || 0); });
    else l.sort(function (a, b) { return (b.kw || 0) - (a.kw || 0); });
    return l;
  }

  function cartao(x) {
    var cl = classe(x);
    var pill = cl === 'mau' ? textoParado(x.paradoDesde, x.paradoDesdeInicio) : cl === 'par' ? 'Com tomadas avariadas' : cl === 'ok' ? 'A funcionar' : 'Sem informação do operador';
    var toms = x.tom.map(function (t) {
      return '<span class="evf-tom ' + t[3] + '"><i></i>' + esc(t[1]) + (t[2] ? ' · ' + n(Math.round(t[2])) + ' kW' : '') + ' · ' + ESTADO[t[3]] + '</span>';
    }).join('');
    var fiab, F = x.f;
    if ((F.leiturasPosto || 0) >= LEIT_MIN && F.disp30 != null) {
      var horas = function (h) { return h >= 48 ? n(Math.round(h / 24)) + ' dias' : NF1.format(h).replace(',0', '') + ' h'; };
      fiab = '<div class="evf-fiab"><div class="evf-sub">' + esc((function () { var t = janelaTxt('nos'); return t.charAt(0).toUpperCase() + t.slice(1); })()) + ':</div>' +
        '<div class="evf-stats"><span>Utilizável <b>' + p(F.disp30) + '</b> do tempo</span>' +
        '<span><b>' + n(F.episodios) + '</b> ' + (F.episodios === 1 ? 'episódio' : 'episódios') + ' de avaria</span>' +
        (F.horasParado > 0 ? '<span>Parado cerca de <b>' + horas(F.horasParado) + '</b></span>' : '') +
        (F.horasParcial > 0 ? '<span>Com avarias parciais cerca de <b>' + horas(F.horasParcial) + '</b></span>' : '') +
        '</div>' + faixa(F.faixa) + '</div>';
    } else if ((F.leiturasPosto || 0) >= LEIT_MIN) {
      fiab = '<div class="evf-fiab">O operador não comunica o estado deste posto.</div>';
    } else {
      fiab = '<div class="evf-fiab evf-sub">Histórico ainda curto para medir a fiabilidade.</div>';
    }
    return '<div class="evf-posto ' + cl + '" id="evf-p-' + esc(x.id) + '">' +
      '<div class="evf-posto-top"><span class="evf-posto-nome">' + esc(nomeOp(x.o)) + (x.esc ? ' · ' + esc(x.esc) : '') + (x.kw ? ' · até ' + n(Math.round(x.kw)) + ' kW' : '') + '</span>' +
      '<span class="evf-pill ' + cl + '">' + esc(pill) + '</span></div>' +
      '<div class="evf-toms">' + toms + '</div>' + fiab +
      '<div class="evf-links"><a href="https://www.google.com/maps/search/?api=1&query=' + x.lat + ',' + x.lng + '" target="_blank" rel="noopener">Abrir no Google Maps</a>' +
      '<button type="button" data-ver="' + esc(x.id) + '">Ver no mapa</button>' +
      '<span class="evf-sub">Código ' + esc(x.id) + (x.est ? ' · concelho estimado pela localização' : '') + '</span></div></div>';
  }

  var LEG_FAIXA = { o: 'a funcionar', p: 'com avarias parciais', x: 'parado', u: 'sem informação', '-': 'sem dados' };
  function faixa(str) {
    if (!str) return '';
    var fim = new Date(R.atualizado).getTime(), out = '';
    for (var i = 0; i < str.length; i++) {
      var d = new Date(fim - (str.length - 1 - i) * DIA).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', timeZone: 'Europe/Lisbon' });
      out += '<span class="' + (str[i] === '-' ? '' : str[i]) + '" title="' + d + ': ' + LEG_FAIXA[str[i]] + '"></span>';
    }
    return '<div class="evf-faixa" role="img" aria-label="Estado do posto em cada um dos últimos ' + str.length + ' dias">' + out + '</div><div class="evf-faixa-leg"><span>há ' + (str.length - 1) + ' dias</span><span>hoje</span></div>';
  }

  var MOSTRAR = 25;
  function desenharLista(mais) {
    var l = filtrados();
    var lim = mais ? l.length : Math.min(l.length, MOSTRAR);
    $('evf-conta').textContent = l.length === atual.postos.length ? n(l.length) + ' postos' : n(l.length) + ' de ' + n(atual.postos.length) + ' postos';
    $('evf-lista').innerHTML = l.slice(0, lim).map(cartao).join('') +
      (lim < l.length ? '<button type="button" class="evf-btn evf-sec evf-mais" id="evf-mais">Mostrar os ' + n(l.length) + ' postos</button>' : '');
    if ($('evf-mais')) $('evf-mais').addEventListener('click', function () { desenharLista(true); });
    $('evf-lista').querySelectorAll('[data-ver]').forEach(function (b) {
      b.addEventListener('click', function () { var m = marcadores[b.getAttribute('data-ver')]; if (m && mapa) { $('evf-map').scrollIntoView({ behavior: 'smooth', block: 'center' }); mapa.setView(m.getLatLng(), 16); m.openPopup(); } });
    });
    if (mapa) desenharMapa();
  }

  function desenharOperadoresConcelho() {
    var ops = {};
    atual.postos.forEach(function (x) {
      var o = ops[x.o] || (ops[x.o] = { t: 0, a: 0, u: 0, pp: 0, n: 0 });
      o.n++; if (x.parado) o.pp++;
      x.tom.forEach(function (t) { o.t++; if (t[3] === 'A' || t[3] === 'I') o.a++; if (t[3] === 'U') o.u++; });
    });
    var l = Object.keys(ops).map(function (k) { var o = ops[k]; o.nome = nomeOp(k); o.pa = o.t - o.u > 0 ? Math.round(o.a / o.t * 1000) / 10 : null; o.cob = o.t ? Math.round((o.t - o.u) / o.t * 1000) / 10 : null; return o; })
      .sort(function (a, b) { return b.t - a.t; });
    var refN = R.nacional.pctAgora;
    var maxPa = Math.max.apply(null, l.map(function (o) { return o.pa || 0; }).concat([refN || 0, 1]));
    $('evf-ops').innerHTML = tabela(
      ['Operador', { t: 'Avariadas agora', c: 'n' }, { t: 'Estado comunicado', c: 'n' }],
      l.map(function (o) {
        return '<tr><td>' + nome(o.nome, n(o.n) + (o.n === 1 ? ' posto' : ' postos') + ' · ' + n(o.t) + ' tomadas' + (o.pp ? ' · <span class="evf-mau-t">' + n(o.pp) + (o.pp === 1 ? ' parado' : ' parados') + '</span>' : '')) + '</td>' +
          '<td class="n">' + (o.pa == null ? '<span class="evf-sub">sem informação</span>' : barra(o.pa, maxPa, refN)) + '</td>' +
          '<td class="n">' + cobPill(o.cob) + '</td></tr>';
      }).join(''),
      'A linha fina em cada barra marca a média nacional de tomadas avariadas agora (' + p(refN) + ').');
  }

  // ---------- mapa (Leaflet, carregado só quando é preciso) ----------
  var leafletPronto = null;
  function carregarMapa(cb) {
    if (window.L && window.L.map) return cb();
    if (!leafletPronto) {
      leafletPronto = new Promise(function (res, rej) {
        var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.appendChild(css);
        var s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s);
      });
    }
    leafletPronto.then(cb).catch(function () { var m = $('evf-map'); if (m) m.hidden = true; });
  }
  function desenharMapa() {
    var el = $('evf-map'); if (!el || !window.L) return;
    if (!mapa || mapa.getContainer() !== el) {
      mapa = L.map(el, { scrollWheelZoom: false });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; colaboradores do OpenStreetMap' }).addTo(mapa);
      camada = L.layerGroup().addTo(mapa);
    }
    camada.clearLayers(); marcadores = {};
    var l = filtrados(), b = [];
    l.forEach(function (x) {
      var cl = classe(x);
      var m = L.circleMarker([x.lat, x.lng], { radius: x.kw >= 50 ? 8 : 6, color: '#fff', weight: 1.5, fillColor: COR[cl], fillOpacity: 0.95 });
      var fi = x.f.leituras >= LEIT_MIN && x.f.pct30 != null ? '<br>Avariado em ' + p(x.f.pct30) + ' das verificações' : '';
      m.bindPopup('<b>' + esc(nomeOp(x.o)) + '</b>' + (x.kw ? ' · até ' + n(Math.round(x.kw)) + ' kW' : '') + '<br>' + x.tom.map(function (t) { return esc(t[1]) + ': ' + ESTADO[t[3]]; }).join('<br>') + fi);
      m.on('click', function () { var c = $('evf-p-' + x.id); if (c) c.style.boxShadow = '0 0 0 3px #02B16955'; });
      m.addTo(camada); marcadores[x.id] = m; b.push([x.lat, x.lng]);
    });
    if (b.length) mapa.fitBounds(b, { padding: [24, 24], maxZoom: 15 });
    setTimeout(function () { mapa.invalidateSize(); }, 50);
  }

  // ---------- localização ----------
  function pelaLocalizacao() {
    if (!navigator.geolocation) return;
    $('evf-geo').textContent = 'A localizar…';
    navigator.geolocation.getCurrentPosition(function (pos) {
      var la = pos.coords.latitude, lo = pos.coords.longitude, melhor = null, dm = Infinity;
      R.concelhos.forEach(function (c) { var d = Math.pow(c.lat - la, 2) + Math.pow((c.lng - lo) * Math.cos(la * Math.PI / 180), 2); if (d < dm) { dm = d; melhor = c; } });
      $('evf-geo').textContent = 'Usar a minha localização';
      if (melhor) abrirConcelho(melhor.s, 'localizacao');
    }, function () { $('evf-geo').textContent = 'Localização indisponível'; }, { timeout: 10000, maximumAge: 600000 });
  }

  // ---------- panorama nacional ----------
  function desenharNacional() {
    var el = $('evf-p-nacional'); if (el.dataset.feito) return; el.dataset.feito = '1';
    var temJanela = R.historico.diasNaJanela >= 2;
    var col = temJanela ? 'p30' : 'pa';
    var rotulo = temJanela ? 'Avariadas, ' + Math.min(30, R.historico.diasNaJanela) + ' dias' : 'Avariadas agora';
    var ops = R.operadores.filter(function (o) { return o.t >= 150 && o[col] != null; }).sort(function (a, b) { return b[col] - a[col]; });
    var conc = R.concelhos.filter(function (c) { return c.t >= 40 && c[col] != null; }).sort(function (a, b) { return b[col] - a[col]; }).slice(0, 15);
    var semNada = R.concelhos.filter(function (c) { return c.t > 0 && c.t - c.a - c.u === 0 && c.a > 0; });
    var html = '';
    if (!temJanela) html += '<p class="evf-aviso">O histórico começou a ' + esc(dataCurta(R.historico.desde)) + '. Até haver pelo menos dois dias, as tabelas mostram o estado do momento.</p>';
    var ref = col === 'p30' ? R.nacional.pct30 : R.nacional.pctAgora;
    var opsAsc = ops.slice().sort(function (a, b) { return a[col] - b[col]; });
    var maxO = Math.max.apply(null, ops.map(function (o) { return Math.max(o.pa || 0, o.p30 || 0); }).concat([ref || 0, 1]));
    html += '<h4 class="evf-h">Operadores, do mais fiável para o menos fiável</h4><div class="evf-sub evf-h-sub">Com 150 tomadas ou mais. Média nacional: ' + p(ref) + (temJanela ? ' nos últimos ' + Math.min(30, R.historico.diasNaJanela) + ' dias' : ' agora') + '.</div>' +
      tabela(
        ['#', 'Operador', { t: temJanela ? 'Avariadas, ' + Math.min(30, R.historico.diasNaJanela) + ' dias' : 'Avariadas agora', c: 'n' }].concat(temJanela ? [{ t: 'Agora', c: 'n evf-opc' }] : []).concat([{ t: 'Estado comunicado', c: 'n' }]),
        opsAsc.map(function (o, i) {
          var cob = temJanela ? o.c30 : o.c;
          return '<tr><td class="evf-rank">' + (i + 1) + '</td><td>' + nome(nomeOp(o.n), n(o.t) + ' tomadas') + '</td>' +
            '<td class="n">' + barra(o[col], maxO, ref) + '</td>' +
            (temJanela ? '<td class="n evf-opc">' + p(o.pa) + '</td>' : '') +
            '<td class="n">' + cobPill(cob) + '</td></tr>';
        }).join(''),
        'A linha fina em cada barra marca a média nacional. "Estado comunicado" é a parte das tomadas para as quais o operador informa o estado; abaixo de 90%, a percentagem de avarias pode parecer melhor do que é.');
    var maxC = Math.max.apply(null, conc.map(function (c) { return c[col] || 0; }).concat([1]));
    html += '<h4 class="evf-h">Concelhos com mais avarias</h4><div class="evf-sub evf-h-sub">Com 40 tomadas ou mais. Toca num concelho para ver os postos.</div>' +
      tabela(
        ['#', 'Concelho', { t: rotulo, c: 'n' }, { t: 'Estado comunicado', c: 'n' }],
        conc.map(function (c, i) {
          var cob = temJanela ? c.c30 : c.c;
          return '<tr><td class="evf-rank">' + (i + 1) + '</td><td>' + nome('<a class="evf-c" data-c="' + esc(c.s) + '">' + esc(c.n) + '</a>', (c.z ? esc(c.z) + ' · ' : '') + n(c.t) + ' tomadas', true) + '</td>' +
            '<td class="n">' + barra(c[col], maxC, ref) + '</td><td class="n">' + cobPill(cob) + '</td></tr>';
        }).join(''));
    html += '<h4 class="evf-h">Postos parados há mais tempo</h4><div class="evf-sub evf-h-sub">Todas as tomadas avariadas, segundo o operador.</div>' +
      tabela(
        ['#', 'Posto', { t: 'Potência', c: 'n evf-opc' }, { t: 'Parado', c: 'n' }],
        R.paradosHaMaisTempo.slice(0, 15).map(function (x, i) {
          return '<tr><td class="evf-rank">' + (i + 1) + '</td><td>' + nome(esc(nomeOp(x.o)), '<a class="evf-c" data-c="' + esc(x.s) + '">' + esc(x.m) + '</a>' + (x.esc ? ' · ' + esc(x.esc) : ''), true) + '</td>' +
            '<td class="n evf-opc">' + (x.kw ? n(Math.round(x.kw)) + ' kW' : '') + '</td>' +
            '<td class="n"><span class="evf-pill mau">' + esc(textoParado(x.desde, x.desdeInicio).replace('Parado ', '')) + '</span></td></tr>';
        }).join(''));
    if (semNada.length) html += '<h4 class="evf-h">Concelhos sem nenhuma tomada a funcionar agora</h4><div class="evf-chips">' + semNada.map(function (c) { return '<a class="evf-chip" data-c="' + esc(c.s) + '">' + esc(c.n) + ' <span>' + n(c.t) + '</span></a>'; }).join('') + '</div>';
    var q = R.qualidade;
    if (q && q.semLocalizacaoValida) html += '<p class="evf-sub">' + n(q.semLocalizacaoValida) + ' tomadas não aparecem nos concelhos porque a fonte não indica o concelho e as coordenadas comunicadas estão fora de Portugal ou longe de qualquer outro posto. Contam para os totais nacionais e dos operadores.</p>';
    el.innerHTML = html;
    el.querySelectorAll('[data-c]').forEach(function (a) { a.addEventListener('click', function () { tab('concelho'); abrirConcelho(a.getAttribute('data-c'), 'nacional'); root.scrollIntoView({ behavior: 'smooth' }); }); });
  }

  function tab(nome) {
    root.querySelectorAll('.evf-tab').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === nome ? 'true' : 'false'); });
    $('evf-p-concelho').hidden = nome !== 'concelho';
    $('evf-p-nacional').hidden = nome !== 'nacional';
    if (nome === 'nacional') { desenharNacional(); evento('nacional'); }
    if (nome === 'concelho' && mapa) setTimeout(function () { mapa.invalidateSize(); }, 50);
  }

  // ---------- arranque ----------
  getJSON('resumo.json').then(function (r) {
    R = r; kpis();
    $('evf-lista-c').innerHTML = R.concelhos.map(function (c) { return '<option value="' + esc(c.n) + '">'; }).join('');
    var q = $('evf-q');
    function tentar() { var c = procurar(q.value); if (c && (!atual || atual.slug !== c.s)) abrirConcelho(c.s); }
    q.addEventListener('change', tentar);
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); tentar(); } });
    $('evf-geo').addEventListener('click', pelaLocalizacao);
    root.querySelectorAll('.evf-tab').forEach(function (b) { b.addEventListener('click', function () { tab(b.dataset.tab); }); });
    var m = location.search.match(/[?&]concelho=([^&]+)/);
    if (m && porSlug(decodeURIComponent(m[1]))) abrirConcelho(decodeURIComponent(m[1]), 'link');
    else $('evf-c').innerHTML = '<p class="evf-sub">Escolhe um concelho para ver cada posto, o estado das tomadas e a fiabilidade nos últimos 30 dias.</p>';
  }).catch(function () {
    $('evf-kpis').innerHTML = '<div class="evf-aviso">Os dados da rede não estão disponíveis neste momento. Tenta de novo daqui a alguns minutos.</div>';
  });
})();
