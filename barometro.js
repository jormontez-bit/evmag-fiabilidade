// EVMag · Barómetro de Fiabilidade dos Postos de Carregamento · página
// Publicado em https://jormontez-bit.github.io/evmag-fiabilidade/barometro.js pelo recolhedor.
// O bloco no WordPress tem só <div id="evbf"></div> e a chamada a este ficheiro.
(function () {
  'use strict';
  var DADOS = 'https://jormontez-bit.github.io/evmag-fiabilidade/';
  var MONITOR = 'https://evmag.pt/postos-de-carregamento/';
  var root = document.getElementById('evbf');
  if (!root || root.dataset.iniciado) return;
  root.dataset.iniciado = '1';

  // ---------- utilitários ----------
  var NF = new Intl.NumberFormat('de-DE');
  var NF1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  function n(x) { return x == null ? '' : NF.format(x); }
  function p(x) { return x == null ? 'sem dados' : NF1.format(x) + '%'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function getJSON(u) { return fetch(DADOS + u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function nomeMes(m, maiuscula) { var a = m.split('-'); var t = MESES[parseInt(a[1], 10) - 1] + ' de ' + a[0]; return maiuscula ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
  function mesCurto(m) { var a = m.split('-'); return MESES[parseInt(a[1], 10) - 1].slice(0, 3) + ' ' + a[0].slice(2); }
  function dia(d) { var a = d.split('-'); return parseInt(a[2], 10) + ' de ' + MESES[parseInt(a[1], 10) - 1]; }
  function horas(h) { if (h == null) return ''; if (h >= 48) return n(Math.round(h / 24)) + ' dias'; return NF1.format(h).replace(',0', '') + ' h'; }
  function nomeOp(t) {
    t = String(t || '');
    if (t.length > 4 && t === t.toUpperCase() && /[A-Z]/.test(t)) return t.toLowerCase().replace(/(^|[\s\-\/])([a-zà-ú])/g, function (m, a, b) { return a + b.toUpperCase(); });
    return t;
  }
  function delta(v, ant) {
    if (v == null || ant == null) return '';
    var d = Math.round((v - ant) * 10) / 10;
    if (d === 0) return '<span class="evbf-d evbf-d0">= ao mês anterior</span>';
    // mais avarias é pior: subida a vermelho, descida a verde
    return '<span class="evbf-d ' + (d > 0 ? 'evbf-dmau' : 'evbf-dbom') + '">' + (d > 0 ? '▲ +' : '▼ ') + NF1.format(d) + ' p.p.</span>';
  }
  function evento(acao, mes) { try { if (window.gtag) window.gtag('event', 'ferramenta_evmag', { ferramenta: 'barometro_fiabilidade', acao: acao, modelo_a: mes || '' }); } catch (e) {} }

  // ---------- estilos (mesma família do Barómetro do Mercado) ----------
  (function estilos() {
    if (!document.querySelector('link[href*="Space+Grotesk"]') && !(document.fonts && document.fonts.check && document.fonts.check('700 20px "Space Grotesk"'))) {
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&display=swap'; document.head.appendChild(l);
    }
    var st = document.createElement('style'); st.id = 'evbf-css';
    st.textContent = [
      '.evbf{--ink:#0E1A14;--mute:#4A5852;--soft:#6B7871;--line:#E2E6E3;--line2:#EEF1EF;--bg:#F6F7F5;--dk:#1B3A2A;--gr:#12A150;--grt:#0B7A45;--ye:#FFD600;--mau:#B4232F;--maubg:#FBE9EA;font-family:Inter,system-ui,sans-serif;color:var(--ink);background:var(--bg);line-height:1.5;border-radius:18px;overflow:hidden;margin:1.5em 0}',
      '.evbf *{box-sizing:border-box}',
      '.evbf [hidden]{display:none!important}',
      '.evbf h2,.evbf h3{font-family:"Space Grotesk",Inter,sans-serif;letter-spacing:-.4px;margin:0;color:inherit}',
      '.evbf p{margin:0}',
      '.evbf a{color:var(--grt)}',
      '.evbf-hero{background:radial-gradient(900px 420px at 85% -10%,rgba(18,161,80,.45),rgba(0,0,0,0) 60%),radial-gradient(700px 380px at -10% 120%,rgba(255,214,0,.16),rgba(0,0,0,0) 60%),var(--dk);color:#fff;padding:44px 28px 36px;display:flex;flex-direction:column;gap:14px}',
      '.evbf-eyebrow{font-size:13px;font-weight:600;letter-spacing:1.5px;text-transform:uppercase;color:#7FE0A8}',
      '.evbf-titulo{font-size:clamp(28px,4.4vw,44px);line-height:1.06;font-weight:700;max-width:820px}',
      '.evbf-lead{font-size:17px;color:#DDE8E1;max-width:760px}',
      '.evbf-fonte{font-size:13px;color:#A9C2B3}',
      '.evbf-sel{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:6px}',
      '.evbf-sel label{font-size:13px;color:#C9DACF}',
      '.evbf-sel label{display:inline!important;margin:0!important}',
      '.evbf-sel select{width:auto!important;max-width:100%;height:auto!important;min-height:0!important;margin:0!important;font:inherit;font-size:15px;font-weight:600;padding:8px 34px 8px 12px!important;border-radius:10px!important;border:1px solid rgba(255,255,255,.25)!important;background-color:rgba(255,255,255,.08)!important;color:#fff!important}',
      '.evbf-sel option{color:#0E1A14}',
      '.evbf-prov{display:inline-block;font-size:12.5px;font-weight:700;background:var(--ye);color:#1B1B00;border-radius:999px;padding:4px 10px}',
      '.evbf-corpo{padding:28px;display:flex;flex-direction:column;gap:34px}',
      '.evbf-sec{display:flex;flex-direction:column;gap:12px}',
      '.evbf-h2{font-size:clamp(21px,2.8vw,26px)}',
      '.evbf-h2::before{content:"";display:inline-block;width:7px;height:.78em;border-radius:3px;background:var(--gr);margin-right:10px;vertical-align:-1px}',
      '.evbf-sub{font-size:14px;color:var(--mute)}',
      '.evbf-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px}',
      '.evbf-kpi{background:#fff;border:1px solid var(--line);border-top:5px solid var(--gr);border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:6px;box-shadow:0 1px 2px rgba(14,26,20,.04),0 8px 24px rgba(14,26,20,.05)}',
      '.evbf-kpi-dk{background:var(--dk);border-color:var(--dk);border-top-color:var(--ye);color:#fff}',
      '.evbf-kpi-y{background:#FFF8D6;border-color:#F0D96B;border-top-color:var(--ye)}',
      '.evbf-kpi-l{font-size:14px;font-weight:500;color:var(--mute)}',
      '.evbf-kpi-dk .evbf-kpi-l,.evbf-kpi-dk .evbf-kpi-s{color:#C9DACF}',
      '.evbf-kpi-v{font-family:"Space Grotesk",Inter,sans-serif;font-size:38px;font-weight:700;letter-spacing:-1px;line-height:1.1}',
      '.evbf-kpi-s{font-size:13px;color:var(--soft)}',
      '.evbf-d{font-size:13px;font-weight:700}',
      '.evbf-dmau{color:var(--mau)}.evbf-kpi-dk .evbf-dmau{color:#FF9AA2}',
      '.evbf-dbom{color:var(--grt)}.evbf-kpi-dk .evbf-dbom{color:#7FE0A8}',
      '.evbf-d0{color:var(--soft);font-weight:500}',
      '.evbf-card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:22px;box-shadow:0 1px 2px rgba(14,26,20,.04),0 8px 24px rgba(14,26,20,.05)}',
      '.evbf-scroll{overflow-x:auto}',
      '.evbf-t{width:100%;border-collapse:separate;border-spacing:0;font-size:14px}',
      '.evbf-t th{background:#F8FAF8;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--mute);padding:10px 12px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}',
      '.evbf-t td{padding:11px 12px;border-bottom:1px solid var(--line2);vertical-align:middle}',
      '.evbf-t th,.evbf-t td{border-left:0!important;border-right:0!important;border-top:0!important}',
      '.evbf-t tbody tr:last-child td{border-bottom:0}',
      '.evbf-t tbody tr:hover td{background:#F8FAF8}',
      '.evbf-t .n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.evbf-t .r{width:34px;text-align:center;color:#9AA7A0;font-weight:700;padding-right:0}',
      '.evbf-nm{font-weight:700;line-height:1.3}',
      '.evbf-nm-s{font-size:12.5px;color:var(--soft);margin-top:2px}',
      '.evbf-bc{display:flex;align-items:center;justify-content:flex-end;gap:10px}',
      '.evbf-bc b{min-width:44px;text-align:right;font-variant-numeric:tabular-nums}',
      '.evbf-bt{position:relative;display:block;width:90px;height:8px;border-radius:4px;background:var(--line2)}',
      '.evbf-bf{position:absolute;left:0;top:0;bottom:0;border-radius:4px}',
      '.evbf-bf.b{background:var(--gr)}.evbf-bf.m{background:#F2B705}.evbf-bf.a{background:var(--mau)}',
      '.evbf-ref{position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:var(--ink);opacity:.35;z-index:1}',
      '.evbf-pill{display:inline-block;font-size:12.5px;font-weight:700;padding:3px 9px;border-radius:999px;white-space:nowrap}',
      '.evbf-pill.ok{background:#E9F7EE;color:var(--grt)}.evbf-pill.cin{background:#EEF1EF;color:#4A5852}.evbf-pill.par{background:#FFF1C2;color:#8A5A00}.evbf-pill.mau{background:var(--maubg);color:var(--mau)}',
      '.evbf-dois{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}',
      '.evbf-dois h3{font-size:17px;margin-bottom:8px}',
      '.evbf-aviso{background:#FFF8D6;border:1px solid #F0D96B;border-radius:12px;padding:12px 14px;font-size:14.5px}',
      '.evbf-lista{margin:0;padding-left:18px}.evbf-lista li{margin:6px 0}',
      '.evbf-btns{display:flex;flex-wrap:wrap;gap:10px}',
      '.evbf-btn{display:inline-flex;align-items:center;gap:6px;padding:10px 16px;border-radius:10px;font-weight:600;font-size:14.5px;text-decoration:none!important;cursor:pointer;border:1.5px solid var(--dk);background:#fff;color:var(--dk)!important}',
      '.evbf-btn.p{background:var(--dk);color:#fff!important}',
      '.evbf-graf svg{width:100%;height:auto;display:block}',
      '.evbf-leg{display:flex;flex-wrap:wrap;gap:16px;font-size:13px;color:var(--mute)}',
      '.evbf-leg i{display:inline-block;width:14px;height:4px;border-radius:2px;margin-right:6px;vertical-align:3px}',
      '.evbf-chips{display:flex;flex-wrap:wrap;gap:6px}',
      '.evbf-chip{font-size:13px;padding:4px 10px;border-radius:999px;background:#EEF1EF;color:#4A5852;font-weight:600}',
      '@media (max-width:560px){.evbf-hero{padding:32px 18px 26px}.evbf-corpo{padding:18px}.evbf-card{padding:14px}.evbf-o{display:none}.evbf-bt{width:32px}.evbf-bc{gap:6px}.evbf-bc b{min-width:0}.evbf-t .r{width:20px}.evbf-t td,.evbf-t th{padding-left:5px;padding-right:5px}.evbf-pill{padding:3px 7px}.evbf-t th,.evbf-t th.n{white-space:normal;font-size:10.5px;vertical-align:bottom}.evbf-kpi-v{font-size:32px}}'
    ].join('\n');
    document.head.appendChild(st);
  })();

  // ---------- componentes ----------
  function nivel(v, ref) { if (v == null || ref == null) return ''; if (v <= ref * 0.85) return 'b'; if (v < ref * 1.3) return 'm'; return 'a'; }
  function barra(v, max, ref) {
    if (v == null) return '<span class="evbf-sub">sem dados</span>';
    var w = Math.max(3, Math.min(100, v / max * 100)), rp = ref != null ? Math.min(100, ref / max * 100) : null;
    return '<div class="evbf-bc"><b>' + p(v) + '</b><span class="evbf-bt">' + (rp != null ? '<i class="evbf-ref" style="left:' + rp + '%"></i>' : '') + '<span class="evbf-bf ' + nivel(v, ref) + '" style="width:' + w + '%"></span></span></div>';
  }
  function cob(c) { if (c == null) return ''; var cl = c >= 95 ? 'ok' : c >= 90 ? 'cin' : 'par'; return '<span class="evbf-pill ' + cl + '">' + Math.round(c) + '%' + (c < 90 ? ' ⚠' : '') + '</span>'; }
  function nome(a, b, html) { return '<div class="evbf-nm">' + (html ? a : esc(a)) + '</div>' + (b ? '<div class="evbf-nm-s">' + b + '</div>' : ''); }
  function tabela(cols, linhas) {
    return '<div class="evbf-card"><div class="evbf-scroll"><table class="evbf-t"><thead><tr>' + cols.map(function (c) {
      return typeof c === 'string' ? '<th' + (c === '#' ? ' class="r"' : '') + '>' + esc(c) + '</th>' : '<th class="' + c.c + '">' + esc(c.t) + '</th>';
    }).join('') + '</tr></thead><tbody>' + linhas + '</tbody></table></div></div>';
  }
  function kpi(l, v, s, cl) { return '<div class="evbf-kpi ' + (cl || '') + '"><span class="evbf-kpi-l">' + esc(l) + '</span><span class="evbf-kpi-v">' + v + '</span>' + (s ? '<span class="evbf-kpi-s">' + s + '</span>' : '') + '</div>'; }
  function linkMonitor(slug, txt) { return slug ? '<a href="' + MONITOR + '?concelho=' + encodeURIComponent(slug) + '&de=barometro">' + esc(txt) + '</a>' : esc(txt || ''); }

  function grafico(meses) {
    // o desenho usa a largura real disponível, para a letra não ficar minúscula no telemóvel
    var W = Math.max(300, Math.min(720, (root.clientWidth || 720) - 70)), H = W < 500 ? 230 : 260, L = 40, R = 14, T = 16, B = 34;
    var series = [
      { k: 'pct', nome: 'Todas as tomadas', cor: '#1B3A2A' },
      { k: 'tipo2', nome: 'Tipo 2', cor: '#12A150' },
      { k: 'ccs2', nome: 'CCS2', cor: '#E0A800' }
    ];
    var max = 0; meses.forEach(function (m) { series.forEach(function (s) { if (m[s.k] > max) max = m[s.k]; }); });
    max = Math.max(2, Math.ceil(max / 2) * 2 + 2);
    var x = function (i) { return meses.length === 1 ? (L + (W - L - R) / 2) : L + i * (W - L - R) / (meses.length - 1); };
    var y = function (v) { return T + (H - T - B) * (1 - v / max); };
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Percentagem de tomadas avariadas por mês">';
    for (var g = 0; g <= max; g += max / 4) { svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g) + '" y2="' + y(g) + '" stroke="#E2E6E3"/><text x="' + (L - 8) + '" y="' + (y(g) + 4) + '" text-anchor="end" font-size="11" fill="#6B7871">' + NF1.format(g).replace(',0', '') + '%</text>'; }
    meses.forEach(function (m, i) { var an = meses.length > 1 && i === meses.length - 1 ? 'end' : (meses.length > 1 && i === 0 ? 'start' : 'middle'); svg += '<text x="' + x(i) + '" y="' + (H - 10) + '" text-anchor="' + an + '" font-size="11.5" fill="#4A5852">' + mesCurto(m.mes) + (m.provisorio ? '*' : '') + '</text>'; });
    series.forEach(function (s) {
      var pts = meses.map(function (m, i) { return m[s.k] == null ? null : [x(i), y(m[s.k])]; }).filter(Boolean);
      if (pts.length > 1) svg += '<polyline fill="none" stroke="' + s.cor + '" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="' + pts.map(function (q) { return q.join(','); }).join(' ') + '"/>';
      pts.forEach(function (q, i) { svg += '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="5" fill="#fff" stroke="' + s.cor + '" stroke-width="3"/>'; });
    });
    var ult = meses[meses.length - 1];
    svg += '</svg>';
    return '<div class="evbf-card evbf-graf">' + svg + '<div class="evbf-leg">' + series.map(function (s) { return '<span><i style="background:' + s.cor + '"></i>' + esc(s.nome) + (ult[s.k] != null ? ': <b>' + p(ult[s.k]) + '</b> em ' + mesCurto(ult.mes) : '') + '</span>'; }).join('') + '</div></div>';
  }

  // ---------- desenho ----------
  var IDX = null, cache = {};
  function ficheiro(m) { return m.provisorio ? 'barometro/atual.json' : 'barometro/' + m.mes + '.json'; }

  function desenhar(entrada) {
    var i = IDX.meses.indexOf(entrada), ant = i > 0 ? IDX.meses[i - 1] : null;
    var k = ficheiro(entrada);
    var pr = cache[k] ? Promise.resolve(cache[k]) : getJSON(k).then(function (d) { cache[k] = d; return d; });
    var pa = ant ? (cache[ficheiro(ant)] ? Promise.resolve(cache[ficheiro(ant)]) : getJSON(ficheiro(ant)).then(function (d) { cache[ficheiro(ant)] = d; return d; })) : Promise.resolve(null);
    Promise.all([pr, pa]).then(function (r) { corpo(r[0], r[1]); }).catch(function () {
      document.getElementById('evbf-corpo').innerHTML = '<p class="evbf-aviso">Não foi possível carregar os dados deste mês. Tenta de novo daqui a pouco.</p>';
    });
  }

  function corpo(d, a) {
    var N = d.nacional, nomeM = nomeMes(d.mes, true);
    var html = '';
    var intervalo = d.periodo.inicio === d.periodo.fim ? 'de ' + dia(d.periodo.inicio) : 'de ' + dia(d.periodo.inicio) + ' a ' + dia(d.periodo.fim);
    if (d.provisorio) html += '<p class="evbf-aviso"><b>Mês em curso, números provisórios.</b> Dados ' + intervalo + ' (' + d.periodo.dias + ' de ' + d.periodo.diasNoMes + ' dias). O mês fecha no dia 1 do mês seguinte e, a partir daí, os números não mudam.</p>';
    else if (d.periodo.dias < d.periodo.diasNoMes) html += '<p class="evbf-aviso">Mês incompleto: há dados de ' + d.periodo.dias + ' dos ' + d.periodo.diasNoMes + ' dias (' + intervalo.replace(/^de /, '') + ').</p>';

    // números do mês
    var prev = a ? a.nacional : null;
    html += '<section class="evbf-sec"><h2 class="evbf-h2">' + esc(nomeM) + ' em números</h2><div class="evbf-kpis">' +
      kpi('Tomadas avariadas', p(N.pct), (a ? delta(N.pct, prev.pct) : 'Média de todas as verificações do mês'), 'evbf-kpi-dk') +
      kpi('Tipo 2 avariadas', p(d.tipo2.pct), a ? delta(d.tipo2.pct, a.tipo2.pct) : n(d.tipo2.tomadas) + ' tomadas') +
      kpi('CCS2 avariadas', p(d.ccs2.pct), a ? delta(d.ccs2.pct, a.ccs2.pct) : n(d.ccs2.tomadas) + ' tomadas') +
      kpi('Postos parados 7 dias ou mais', n(N.postosParados7Dias), 'Soma do tempo com todas as tomadas avariadas', 'evbf-kpi-y') +
      kpi('Estado comunicado', p(N.cobertura), 'Parte das verificações com estado informado pelo operador') +
      '</div><p class="evbf-sub">' + n(N.tomadas) + ' tomadas e ' + n(N.postos) + ' postos da rede pública, ' + n(d.periodo.leituras) + ' verificações em ' + d.periodo.dias + (d.periodo.dias === 1 ? ' dia' : ' dias') + '.</p></section>';

    // evolução
    html += '<section class="evbf-sec"><h2 class="evbf-h2">Evolução mês a mês</h2><p class="evbf-sub">Percentagem de tomadas avariadas em cada mês.' + (IDX.meses.length < 3 ? ' A série começou em ' + nomeMes(IDX.meses[0].mes) + '; o gráfico ganha forma com os meses seguintes.' : '') + (IDX.meses.some(function (m) { return m.provisorio; }) ? ' * mês em curso.' : '') + '</p>' + grafico(IDX.meses) + '</section>';

    // operadores
    var antOps = {}; if (a) a.operadores.forEach(function (o) { antOps[o.n] = o; });
    var eleg = d.operadores.filter(function (o) { return o.elegivel; }).sort(function (x, y) { return x.pct - y.pct; });
    var fora = d.operadores.filter(function (o) { return o.tomadas >= d.criterios.rankingMinTomadas && !o.elegivel; });
    var maxO = Math.max.apply(null, eleg.map(function (o) { return o.pct || 0; }).concat([N.pct || 0, 1]));
    html += '<section class="evbf-sec"><h2 class="evbf-h2">Operadores, do mais fiável para o menos fiável</h2>' +
      '<p class="evbf-sub">Entram na classificação os operadores com pelo menos ' + n(d.criterios.rankingMinTomadas) + ' tomadas e que comunicam o estado de pelo menos ' + d.criterios.rankingMinCobertura + '% delas. A linha fina marca a média nacional (' + p(N.pct) + ').</p>' +
      tabela(['#', 'Operador', { t: 'Avariadas', c: 'n' }].concat(a ? [{ t: 'Vs. mês anterior', c: 'n evbf-o' }] : []).concat([{ t: 'Tempo parado por posto', c: 'n evbf-o' }, { t: 'Estado comunicado', c: 'n' }]),
        eleg.map(function (o, i) {
          var ao = antOps[o.n];
          return '<tr><td class="r">' + (i + 1) + '</td><td>' + nome(nomeOp(o.n), n(o.postos) + ' postos · ' + n(o.tomadas) + ' tomadas') + '</td><td class="n">' + barra(o.pct, maxO, N.pct) + '</td>' +
            (a ? '<td class="n evbf-o">' + (ao && ao.elegivel ? delta(o.pct, ao.pct) : '<span class="evbf-sub">novo</span>') + '</td>' : '') +
            '<td class="n evbf-o">' + horas(o.postos ? o.horasParado / o.postos : null) + '</td><td class="n">' + cob(o.cobertura) + '</td></tr>';
        }).join('')) +
      (fora.length ? '<p class="evbf-sub"><b>Fora da classificação por estado comunicado insuficiente:</b> ' + fora.map(function (o) { return esc(nomeOp(o.n)) + ' (' + Math.round(o.cobertura) + '%)'; }).join(', ') + '. Sem o estado de parte das tomadas, a percentagem de avarias destes operadores pode parecer melhor do que é.</p>' : '') +
      '</section>';

    // concelhos
    var cs = d.concelhos.filter(function (c) { return c.tomadas >= 40 && c.pct != null; });
    var piores = cs.slice().sort(function (x, y) { return y.pct - x.pct; }).slice(0, 10);
    var melhores = cs.slice().sort(function (x, y) { return x.pct - y.pct || y.tomadas - x.tomadas; }).slice(0, 10);
    var maxC = Math.max.apply(null, piores.map(function (c) { return c.pct; }).concat([1]));
    var linC = function (c, i) { return '<tr><td class="r">' + (i + 1) + '</td><td>' + nome(linkMonitor(c.s, c.n), '<span style="white-space:nowrap">' + n(c.tomadas) + ' tomadas</span>' + (c.cobertura != null && c.cobertura < 90 ? ' · <span class="evbf-pill par">estado ' + Math.round(c.cobertura) + '% ⚠</span>' : ''), true) + '</td><td class="n">' + barra(c.pct, maxC, N.pct) + '</td></tr>'; };
    var colsC = ['#', 'Concelho', { t: 'Avariadas', c: 'n' }];
    html += '<section class="evbf-sec"><h2 class="evbf-h2">Concelhos</h2><p class="evbf-sub">Concelhos com pelo menos 40 tomadas. Toca no nome para ver os postos no Monitor.</p><div class="evbf-dois">' +
      '<div><h3>Mais avarias</h3>' + tabela(colsC, piores.map(linC).join('')) + '</div>' +
      '<div><h3>Menos avarias</h3>' + tabela(colsC, melhores.map(linC).join('')) + '</div></div></section>';

    // postos
    var maxP = d.maisParados.slice(0, 10);
    html += '<section class="evbf-sec"><h2 class="evbf-h2">Postos parados mais tempo</h2><p class="evbf-sub">Tempo, estimado, com todas as tomadas avariadas segundo o operador.</p>' +
      (maxP.length ? tabela(['#', 'Posto', { t: 'Potência', c: 'n evbf-o' }, { t: 'Parado', c: 'n' }],
        maxP.map(function (x, i) { return '<tr><td class="r">' + (i + 1) + '</td><td>' + nome(esc(nomeOp(x.o)), linkMonitor(x.s, x.m) + (x.esc ? ' · ' + esc(x.esc) : ''), true) + '</td><td class="n evbf-o">' + (x.kw ? n(Math.round(x.kw)) + ' kW' : '') + '</td><td class="n"><span class="evbf-pill mau">' + horas(x.horas) + '</span></td></tr>'; }).join(''))
        : '<p class="evbf-sub">Nenhum posto esteve totalmente parado neste período.</p>') + '</section>';
    var ep = d.maisEpisodios.slice(0, 10);
    if (ep.length) html += '<section class="evbf-sec"><h2 class="evbf-h2">Postos com mais episódios de avaria</h2><p class="evbf-sub">Vezes em que um posto sem avarias passou a ter pelo menos uma tomada avariada. Muitos episódios indicam falhas intermitentes.</p>' +
      tabela(['#', 'Posto', { t: 'Episódios', c: 'n' }, { t: 'Com avarias', c: 'n evbf-o' }],
        ep.map(function (x, i) { return '<tr><td class="r">' + (i + 1) + '</td><td>' + nome(esc(nomeOp(x.o)), linkMonitor(x.s, x.m) + (x.esc ? ' · ' + esc(x.esc) : ''), true) + '</td><td class="n"><b>' + n(x.episodios) + '</b></td><td class="n evbf-o">' + horas(x.horasParcial + x.horasParado) + '</td></tr>'; }).join('')) + '</section>';

    document.getElementById('evbf-corpo').innerHTML = html + fixo();
    ligarFixo(d);
  }

  // secções fixas: análises, método, dados
  function fixo() {
    return '<section class="evbf-sec"><h2 class="evbf-h2">As análises de cada mês</h2><div id="evbf-analises" class="evbf-sub">A carregar…</div></section>' +
      '<section class="evbf-sec"><h2 class="evbf-h2">Como fazemos</h2><div class="evbf-card"><ul class="evbf-lista">' +
      '<li>Lemos de 30 em 30 minutos o Ponto de Acesso Nacional, a lista de todos os postos públicos de carregamento comunicados pelos operadores, publicada pela MOBI.E no portal Mobi.Data.</li>' +
      '<li><b>Avariada</b> é uma tomada que o operador dá como fora de serviço ou inoperacional. A percentagem do mês é a parte de todas as verificações em que as tomadas estavam avariadas.</li>' +
      '<li><b>Estado comunicado</b> é a parte das verificações em que o operador informou o estado. Só entram na classificação os operadores com pelo menos 150 tomadas e 90% de estado comunicado.</li>' +
      '<li>As horas parado são estimadas: cada verificação representa cerca de 30 minutos e não sabemos a hora exata em que uma avaria começa ou acaba.</li>' +
      '<li>O estado é o que cada operador declara e pode ter atraso. Um posto pode funcionar aparecendo avariado, e o contrário também acontece.</li>' +
      '<li>Cada mês fecha no dia 1 do mês seguinte. A partir daí, os números ficam fixos e são os que citamos nas análises.</li>' +
      '<li>Os dados completos de cada mês, incluindo uma cópia diária do ficheiro original, ficam arquivados e públicos.</li>' +
      '</ul></div></section>' +
      '<section class="evbf-sec"><h3>Usar estes dados</h3><p class="evbf-sub">Podes descarregar os números e citá-los, com referência ao Barómetro de Fiabilidade EVMag.</p><div class="evbf-btns">' +
      '<a class="evbf-btn p" id="evbf-csv">Descarregar CSV</a><a class="evbf-btn" id="evbf-json" target="_blank" rel="noopener">Dados do mês (JSON)</a>' +
      '<a class="evbf-btn" href="https://github.com/jormontez-bit/evmag-fiabilidade/releases" target="_blank" rel="noopener">Arquivo completo</a><a class="evbf-btn" id="evbf-cit">Copiar citação</a>' +
      '<a class="evbf-btn" href="' + MONITOR + '?de=barometro">Abrir o Monitor dos Postos</a></div></section>';
  }
  function ligarFixo(d) {
    document.getElementById('evbf-json').href = DADOS + ficheiro(d);
    document.getElementById('evbf-csv').addEventListener('click', function () {
      var linhas = [['mes', 'provisorio', 'dias_com_dados', 'pct_tomadas_avariadas', 'pct_tipo2_avariadas', 'pct_ccs2_avariadas', 'pct_estado_comunicado', 'postos_parados_7_dias']];
      IDX.meses.forEach(function (m) { linhas.push([m.mes, m.provisorio ? 'sim' : 'nao', m.dias, m.pct, m.tipo2, m.ccs2, m.cobertura, m.postosParados7Dias]); });
      var csv = linhas.map(function (l) { return l.map(function (v) { return v == null ? '' : String(v).replace('.', ','); }).join(';'); }).join('\n');
      var b = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), u = URL.createObjectURL(b), aEl = document.createElement('a');
      aEl.href = u; aEl.download = 'barometro-fiabilidade-evmag.csv'; document.body.appendChild(aEl); aEl.click(); aEl.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 1000);
      evento('csv', d.mes);
    });
    document.getElementById('evbf-cit').addEventListener('click', function () {
      var t = 'Barómetro de Fiabilidade dos Postos de Carregamento, EVMag, ' + nomeMes(d.mes) + (d.provisorio ? ' (provisório)' : '') + '. Dados: Ponto de Acesso Nacional (MOBI.E). ' + location.href.split('#')[0];
      var b = this; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { b.textContent = 'Citação copiada'; }).catch(function () { window.prompt('Copia a citação:', t); });
    });
    // análises: artigos publicados do EVMag cujo excerto refere o Barómetro de Fiabilidade (como o modelo do artigo mensal); só funciona dentro do evmag.pt
    fetch('/wp-json/wp/v2/posts?search=' + encodeURIComponent('Barómetro de Fiabilidade') + '&per_page=20&_fields=title,link,date,excerpt').then(function (r) { return r.ok ? r.json() : []; }).then(function (l) {
      l = (l || []).filter(function (x) { return /bar[óo]metro de fiabilidade/i.test((x.excerpt && x.excerpt.rendered) || '') || /bar[óo]metro de fiabilidade/i.test(x.title.rendered); });
      var el = document.getElementById('evbf-analises'); if (!el) return;
      el.innerHTML = l.length ? '<ul class="evbf-lista">' + l.map(function (x) { return '<li><a href="' + esc(x.link) + '">' + x.title.rendered + '</a></li>'; }).join('') + '</ul>' : 'A primeira análise mensal sai no início de janeiro de 2027, com os números de dezembro.';
    }).catch(function () { var el = document.getElementById('evbf-analises'); if (el) el.textContent = 'A primeira análise mensal sai no início de janeiro de 2027, com os números de dezembro.'; });
  }

  // ---------- arranque ----------
  root.className = 'evbf';
  root.innerHTML = '<section class="evbf-hero"><p class="evbf-eyebrow">Barómetro EVMag · Rede de carregamento</p>' +
    '<h2 class="evbf-titulo">Quantos postos de carregamento estão avariados em Portugal, mês a mês</h2>' +
    '<p class="evbf-lead">A fiabilidade da rede pública de carregamento, medida de 30 em 30 minutos em todas as tomadas. Cada mês fecha no dia 1 do mês seguinte.</p>' +
    '<p class="evbf-fonte">Fonte: Ponto de Acesso Nacional (MOBI.E), com cálculos EVMag</p>' +
    '<div class="evbf-sel" id="evbf-sel"></div></section><div class="evbf-corpo" id="evbf-corpo"><p class="evbf-sub">A carregar os dados…</p></div>';
  getJSON('barometro/indice.json').then(function (ix) {
    IDX = ix;
    if (!ix.meses || !ix.meses.length) { document.getElementById('evbf-corpo').innerHTML = '<p class="evbf-aviso">Ainda não há dados mensais.</p>' + fixo(); return; }
    var sel = document.getElementById('evbf-sel');
    sel.innerHTML = '<label for="evbf-mes">Mês</label><select id="evbf-mes">' + ix.meses.slice().reverse().map(function (m) { return '<option value="' + m.mes + '">' + esc(nomeMes(m.mes, true)) + (m.provisorio ? ' (em curso)' : '') + '</option>'; }).join('') + '</select>' +
      (ix.meses[ix.meses.length - 1].provisorio ? ' <span class="evbf-prov" id="evbf-provtag">Provisório</span>' : '');
    var pedido = (location.search.match(/[?&]mes=(\d{4}-\d{2})/) || [])[1];
    var escolhido = ix.meses.filter(function (m) { return m.mes === pedido; })[0] || ix.meses.filter(function (m) { return !m.provisorio; }).slice(-1)[0] || ix.meses[ix.meses.length - 1];
    document.getElementById('evbf-mes').value = escolhido.mes;
    var tag = document.getElementById('evbf-provtag'); if (tag) tag.hidden = !escolhido.provisorio;
    document.getElementById('evbf-mes').addEventListener('change', function () {
      var m = ix.meses.filter(function (x) { return x.mes === this.value; }, this)[0];
      if (tag) tag.hidden = !m.provisorio;
      document.getElementById('evbf-corpo').innerHTML = '<p class="evbf-sub">A carregar…</p>';
      desenhar(m); evento('escolher', m.mes);
    });
    desenhar(escolhido);
  }).catch(function () { document.getElementById('evbf-corpo').innerHTML = '<p class="evbf-aviso">Os dados do barómetro não estão disponíveis neste momento.</p>'; });
})();
