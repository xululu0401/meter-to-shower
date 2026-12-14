(function () {
  'use strict';

  var Core = window.AppCore;
  var STORAGE_KEY = 'meter_to_shower_v1_state';

  var state = Core.cloneInput(Core.DEFAULT_INPUT);
  var lastUndoSnapshot = null;
  var lastUndoLabel = '';
  var lastResult = null;

  var els = {
    presetBar: document.getElementById('presetBar'),
    errorBanner: document.getElementById('errorBanner'),
    errorList: document.getElementById('errorList'),
    verdictBar: document.getElementById('verdictBar'),
    verdictTitle: document.getElementById('verdictTitle'),
    barChip: document.getElementById('barChip'),
    wfSvg: document.getElementById('wfSvg'),
    kpiTop: document.getElementById('kpiTop'),
    kpiTopSub: document.getElementById('kpiTopSub'),
    kpiVel: document.getElementById('kpiVel'),
    kpiVelSub: document.getElementById('kpiVelSub'),
    kpiMaxFlow: document.getElementById('kpiMaxFlow'),
    kpiMaxFlowSub: document.getElementById('kpiMaxFlowSub'),
    kpiPump: document.getElementById('kpiPump'),
    kpiPumpSub: document.getElementById('kpiPumpSub'),
    inpInlet: document.getElementById('inpInlet'),
    inpFlow: document.getElementById('inpFlow'),
    inpId: document.getElementById('inpId'),
    inpLen: document.getElementById('inpLen'),
    inpElev: document.getElementById('inpElev'),
    inpFit: document.getElementById('inpFit'),
    inpDev: document.getElementById('inpDev'),
    inpRough: document.getElementById('inpRough'),
    inpTarget: document.getElementById('inpTarget'),
    undoBar: document.getElementById('undoBar'),
    undoText: document.getElementById('undoText'),
    btnUndo: document.getElementById('btnUndo'),
    sugList: document.getElementById('sugList'),
    sizeBody: document.getElementById('sizeBody'),
    btnReset: document.getElementById('btnReset'),
    btnImportJson: document.getElementById('btnImportJson'),
    fileImport: document.getElementById('fileImport'),
    btnCsv: document.getElementById('btnCsv'),
    btnMd: document.getElementById('btnMd'),
    btnJson: document.getElementById('btnJson'),
    btnPng: document.getElementById('btnPng'),
    statusMsg: document.getElementById('statusMsg')
  };

  function setStatus(m) { els.statusMsg.textContent = m; }
  function fmt(n, d) { return (typeof n === 'number' && Number.isFinite(n)) ? n.toFixed(d) : '—'; }
  function escHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function saveLocal() {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function loadLocal() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      var parsed = JSON.parse(raw);
      var chk = Core.validateInput(parsed);
      if (chk.ok) { state = Core.cloneInput(chk.input); return true; }
    } catch (e) {}
    return false;
  }

  function syncInputs() {
    els.inpInlet.value = String(state.inletMpa);
    els.inpFlow.value = String(state.flowLpm);
    els.inpId.value = String(state.pipeIdMm);
    els.inpLen.value = String(state.pipeLenM);
    els.inpElev.value = String(state.elevM);
    els.inpFit.value = String(state.fittingsCount);
    els.inpDev.value = String(state.deviceLossMpa);
    els.inpRough.value = String(state.roughMm);
    els.inpTarget.value = String(state.targetMpa);
  }

  function readRawInputs() {
    function p(el) { var s = String(el.value).trim(); return s === '' ? NaN : Number(s); }
    return {
      inletMpa: p(els.inpInlet),
      flowLpm: p(els.inpFlow),
      pipeIdMm: p(els.inpId),
      pipeLenM: p(els.inpLen),
      elevM: p(els.inpElev),
      fittingsCount: p(els.inpFit),
      deviceLossMpa: p(els.inpDev),
      roughMm: p(els.inpRough),
      targetMpa: p(els.inpTarget)
    };
  }

  function setExportsEnabled(on) {
    els.btnCsv.disabled = !on;
    els.btnMd.disabled = !on;
    els.btnJson.disabled = !on;
    els.btnPng.disabled = !on;
  }

  function renderWaterfallSvg(res) {
    var W = 920, H = 260;
    var parts = ['<rect x="0" y="0" width="920" height="260" fill="#f8fbfd"/>'];
    if (!res || !res.ok) {
      parts.push('<text x="460" y="135" text-anchor="middle" fill="#b4232c" font-size="14">参数无效，无法绘制水压阶梯瀑布图</text>');
      els.wfSvg.innerHTML = parts.join('');
      return;
    }

    var inp = res.input;
    var c = res.current;
    var vals = c.stages.map(function (s) { return s.val; });
    var maxP = Math.max(inp.inletMpa, inp.targetMpa, Math.max.apply(null, vals)) * 1.18;
    var minP = Math.min(0, Math.min.apply(null, vals) * 1.15);
    var pL = 62, pR = 890, pT = 32, pB = 206;

    function sy(v) { return pT + ((maxP - v) / (maxP - minP)) * (pB - pT); }

    // Zero baseline
    var yZero = sy(0);
    parts.push('<line x1="' + pL + '" y1="' + yZero.toFixed(1) + '" x2="' + pR + '" y2="' + yZero.toFixed(1) + '" stroke="#94a3b8" stroke-width="1.5"/>');
    parts.push('<text x="' + (pL - 8) + '" y="' + (yZero + 4).toFixed(1) + '" text-anchor="end" fill="#4b657a" font-size="11" font-family="monospace">0.00</text>');

    // Target line (legend placed in top-right header so it never collides with bars)
    var yTgt = sy(inp.targetMpa);
    parts.push('<line x1="' + pL + '" y1="' + yTgt.toFixed(1) + '" x2="' + pR + '" y2="' + yTgt.toFixed(1) + '" stroke="#147a4c" stroke-width="1.6" stroke-dasharray="6,4"/>');
    parts.push('<line x1="' + (pR - 178) + '" y1="15" x2="' + (pR - 150) + '" y2="15" stroke="#147a4c" stroke-width="2" stroke-dasharray="5,3"/>');
    parts.push('<text x="' + (pR - 4) + '" y="19" text-anchor="end" fill="#147a4c" font-size="11.5" font-weight="700" font-family="monospace">花洒舒适线 ' + fmt(inp.targetMpa, 2) + ' MPa</text>');

    // Top axis label
    parts.push('<text x="' + (pL - 8) + '" y="' + (pT + 6) + '" text-anchor="end" fill="#4b657a" font-size="11" font-family="monospace">' + fmt(maxP, 2) + '</text>');
    parts.push('<text x="14" y="20" fill="#4b657a" font-size="11" font-weight="700">MPa</text>');

    // 6 bars: Inlet, 4 loss/gain steps, Residual
    var bars = [
      { label: '① 入户水表', top: c.inletMpa, bot: 0, fill: '#0e5a8a', txt: fmt(c.inletMpa, 3) },
      { label: '② 爬升高差', top: Math.max(c.stages[0].val, c.stages[1].val), bot: Math.min(c.stages[0].val, c.stages[1].val), fill: c.lossElevMpa > 0 ? '#d97706' : '#147a4c', txt: (c.lossElevMpa >= 0 ? '−' : '+') + fmt(Math.abs(c.lossElevMpa), 3) },
      { label: '③ 滤芯/热水器', top: c.stages[1].val, bot: c.stages[2].val, fill: '#ea580c', txt: '−' + fmt(c.lossDevMpa, 3) },
      { label: '④ 管路沿程摩阻', top: c.stages[2].val, bot: c.stages[3].val, fill: '#dc2626', txt: '−' + fmt(c.lossMajorMpa, 3) },
      { label: '⑤ 弯头局部阻力', top: c.stages[3].val, bot: c.stages[4].val, fill: '#e11d48', txt: '−' + fmt(c.lossMinorMpa, 3) },
      { label: '⑥ 花洒剩余动压', top: Math.max(0, c.residualMpa), bot: Math.min(0, c.residualMpa), fill: c.tone === 'safe' ? '#147a4c' : (c.tone === 'warn' ? '#d97706' : '#b4232c'), txt: fmt(c.residualMpa, 3) }
    ];

    var slotW = (pR - pL) / bars.length;
    var barW = Math.min(86, slotW * 0.58);

    bars.forEach(function (b, idx) {
      var cx = pL + slotW * (idx + 0.5);
      var bx = cx - barW / 2;
      var y1 = sy(b.top);
      var y2 = sy(b.bot);
      var h = Math.max(3, Math.abs(y2 - y1));
      var yTop = Math.min(y1, y2);

      // Connector dashed line from previous stage end
      if (idx > 0 && idx < 5) {
        var prevEndY = sy(c.stages[idx - 1].val);
        var prevCx = pL + slotW * (idx - 0.5);
        parts.push('<line x1="' + (prevCx + barW / 2).toFixed(1) + '" y1="' + prevEndY.toFixed(1) + '" x2="' + bx.toFixed(1) + '" y2="' + prevEndY.toFixed(1) + '" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3,3"/>');
      }
      if (idx === 5) {
        var endY = sy(c.residualMpa);
        var p4Cx = pL + slotW * 4.5;
        parts.push('<line x1="' + (p4Cx + barW / 2).toFixed(1) + '" y1="' + endY.toFixed(1) + '" x2="' + bx.toFixed(1) + '" y2="' + endY.toFixed(1) + '" stroke="#94a3b8" stroke-width="1" stroke-dasharray="3,3"/>');
      }

      parts.push('<rect x="' + bx.toFixed(1) + '" y="' + yTop.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + b.fill + '" rx="4"/>');
      parts.push('<text x="' + cx.toFixed(1) + '" y="' + Math.max(16, yTop - 6).toFixed(1) + '" text-anchor="middle" fill="#122636" font-size="12" font-weight="800" font-family="monospace">' + b.txt + '</text>');
      parts.push('<text x="' + cx.toFixed(1) + '" y="' + (pB + 22) + '" text-anchor="middle" fill="#4b657a" font-size="12" font-weight="600">' + b.label + '</text>');
    });

    parts.push('<text x="460" y="250" text-anchor="middle" fill="#4b657a" font-size="11.5">总压降 ' + fmt(c.totalLossMpa, 3) + ' MPa（约 ' + fmt(Core.mpaToMeters(c.totalLossMpa), 1) + ' 米水柱） · 雷诺数 Re=' + Math.round(c.reynolds) + ' · 摩擦因子 f=' + fmt(c.frictionF, 4) + '</text>');
    els.wfSvg.innerHTML = parts.join('');
  }

  function renderError(errors) {
    lastResult = null;
    els.errorBanner.classList.add('show');
    els.errorList.innerHTML = errors.map(function (e) { return '<li>' + escHtml(e) + '</li>'; }).join('');
    els.verdictBar.className = 'verdict-bar danger';
    els.verdictTitle.textContent = '参数无效，已暂停核算';
    els.barChip.textContent = '—';
    renderWaterfallSvg(null);
    els.kpiTop.textContent = '—'; els.kpiTopSub.textContent = '';
    els.kpiVel.textContent = '—'; els.kpiVelSub.textContent = '';
    els.kpiMaxFlow.textContent = '—'; els.kpiMaxFlowSub.textContent = '';
    els.kpiPump.textContent = '—'; els.kpiPumpSub.textContent = '';
    els.sugList.innerHTML = '<div class="sug-item"><p>请修正输入参数后查看改造建议。</p></div>';
    els.sizeBody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--muted);">参数无效，管径表已清空</td></tr>';
    setExportsEnabled(false);
  }

  function renderResult(res) {
    lastResult = res;
    var inp = res.input;
    var c = res.current;
    els.errorBanner.classList.remove('show');
    els.errorList.innerHTML = '';
    setExportsEnabled(true);

    els.verdictBar.className = 'verdict-bar ' + c.tone;
    els.verdictTitle.textContent = c.verdictTitle;
    els.barChip.textContent = '残压 ' + fmt(c.residualMpa, 3) + ' MPa (' + fmt(c.residualMpa * 10, 2) + ' bar)';

    renderWaterfallSvg(res);

    els.kpiTop.textContent = c.topBottleneck.name;
    var pct = c.totalLossMpa > 1e-6 ? (c.topBottleneck.mpa / c.totalLossMpa * 100) : 0;
    els.kpiTopSub.textContent = '吃掉 ' + fmt(c.topBottleneck.mpa, 3) + ' MPa（占总损 ' + fmt(pct, 0) + '%）';

    els.kpiVel.textContent = fmt(c.velocityMs, 2) + ' m/s';
    els.kpiVelSub.textContent = c.highVelWarn ? '高于 2.0 m/s 易出水流噪声' : '在 2.0 m/s 静音经济流速内';

    els.kpiMaxFlow.textContent = c.maxFlowOkLpm > 0 ? (fmt(c.maxFlowOkLpm, 1) + ' L/min') : '无法达标';
    els.kpiMaxFlowSub.textContent = c.maxFlowOkLpm > 0 ? ('维持 ≥' + fmt(inp.targetMpa, 2) + ' MPa 动压上限') : '静压+设备损已超入户压力';

    els.kpiPump.textContent = c.deficitMpa > 0 ? (fmt(c.pumpHeadM, 1) + ' 米') : '无需增压';
    els.kpiPumpSub.textContent = c.deficitMpa > 0 ? ('最低补压 ' + fmt(c.deficitMpa, 3) + ' MPa') : '靠自然水压即可满足目标';

    if (!res.suggestions || res.suggestions.length === 0) {
      els.sugList.innerHTML = '<div class="sug-item"><h4>当前管路水压充沛且流速平稳</h4><p>可点击下方不同管径对比余量，或调高同时用水流量模拟厨卫齐开。</p></div>';
    } else {
      els.sugList.innerHTML = res.suggestions.map(function (s, idx) {
        return '<div class="sug-item"><h4>' + escHtml(s.title) + '</h4><p>' + escHtml(s.summary) + '</p>' +
          '<button type="button" class="btn primary" data-sug-idx="' + idx + '">试改验证</button></div>';
      }).join('');
    }

    els.sizeBody.innerHTML = res.sizeTable.map(function (r) {
      var isCur = Math.abs(r.idMm - inp.pipeIdMm) < 0.25;
      var stText = r.status === 'ok' ? '充沛平稳' : (r.status === 'noisy' ? '够压偏吵' : (r.status === 'weak' ? '水压偏软' : '严重缺压'));
      return '<tr class="click-row' + (isCur ? ' cur-row' : '') + '" data-idmm="' + r.idMm + '">' +
        '<td>' + escHtml(r.label) + '</td>' +
        '<td>' + fmt(r.velocityMs, 2) + '</td>' +
        '<td>' + fmt(r.pipeLossMpa, 3) + '</td>' +
        '<td>' + fmt(r.residualMpa, 3) + '</td>' +
        '<td><span class="pill ' + r.tone + '">' + stText + '</span></td>' +
        '</tr>';
    }).join('');
  }

  function recompute(persist) {
    var raw = readRawInputs();
    var res = Core.analyze(raw);
    if (!res.ok) { renderError(res.errors); return; }
    state = Core.cloneInput(res.input);
    if (persist !== false) saveLocal();
    renderResult(res);
  }

  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }
  function csvSafe(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportCsv() {
    if (!lastResult || !lastResult.ok) return;
    var lines = [['主管规格', '内径(mm)', '流速(m/s)', '管路+弯头压降(MPa)', '花洒残压(MPa)', '判定'].map(csvSafe).join(',')];
    lastResult.sizeTable.forEach(function (r) {
      lines.push([r.label, r.idMm, r.velocityMs.toFixed(2), r.pipeLossMpa.toFixed(4), r.residualMpa.toFixed(4), r.status].map(csvSafe).join(','));
    });
    triggerDownload(new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }), 'meter-to-shower-sizes.csv');
    setStatus('已导出 CSV（家装管径流速与残压对照表）。');
  }

  function exportMd() {
    if (!lastResult || !lastResult.ok) return;
    var inp = lastResult.input;
    var c = lastResult.current;
    var md = [
      '# 从水表到花洒 — 入户水压阶梯损与管径摩阻报告',
      '',
      '> 提示：默认参数为虚构工程示例，按 20°C 清水单支串联定常管流估算，不含多支路并联环网或结垢实测。',
      '',
      '## 当前水路核算',
      '- 参数：入户 ' + inp.inletMpa + ' MPa · 流量 ' + inp.flowLpm + ' L/min · 内径 ' + inp.pipeIdMm + ' mm · 管长 ' + inp.pipeLenM + ' m · 爬升 ' + inp.elevM + ' m · 弯头 ' + inp.fittingsCount + ' 个 · 设备压降 ' + inp.deviceLossMpa + ' MPa',
      '- 四段损耗：爬升高差 ' + fmt(c.lossElevMpa, 3) + ' MPa · 滤芯/热水器 ' + fmt(c.lossDevMpa, 3) + ' MPa · 沿程摩阻 ' + fmt(c.lossMajorMpa, 3) + ' MPa · 弯头局部 ' + fmt(c.lossMinorMpa, 3) + ' MPa（总损 ' + fmt(c.totalLossMpa, 3) + ' MPa）',
      '- **结论**：' + c.verdictTitle,
      '- 最大瓶颈：' + c.topBottleneck.name + ' · 流速 ' + fmt(c.velocityMs, 2) + ' m/s · 达标所需扬程 ' + (c.deficitMpa > 0 ? fmt(c.pumpHeadM, 1) + ' m' : '无需增压'),
      '',
      '## 常见管径对照',
      '| 主管规格 | 流速 (m/s) | 管+弯损 (MPa) | 花洒残压 (MPa) | 状态 |',
      '|---|---|---|---|---|'
    ];
    lastResult.sizeTable.forEach(function (r) {
      md.push('| ' + r.label + ' | ' + fmt(r.velocityMs, 2) + ' | ' + fmt(r.pipeLossMpa, 3) + ' | ' + fmt(r.residualMpa, 3) + ' | ' + r.status + ' |');
    });
    triggerDownload(new Blob([md.join('\n')], { type: 'text/markdown;charset=utf-8' }), 'meter-to-shower-report.md');
    setStatus('已导出 Markdown 水压报告。');
  }

  function exportJson() {
    if (!lastResult || !lastResult.ok) return;
    var c = lastResult.current;
    var payload = {
      app: 'meter-to-shower',
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      input: lastResult.input,
      summary: {
        velocityMs: Number(c.velocityMs.toFixed(3)),
        lossMajorMpa: Number(c.lossMajorMpa.toFixed(4)),
        totalLossMpa: Number(c.totalLossMpa.toFixed(4)),
        residualMpa: Number(c.residualMpa.toFixed(4)),
        pumpHeadM: Number(c.pumpHeadM.toFixed(2)),
        status: c.status
      }
    };
    triggerDownload(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }), 'meter-to-shower-backup.json');
    setStatus('已导出 JSON 备份。');
  }

  function wrapText(ctx, text, maxW) {
    var lines = [], cur = '';
    for (var i = 0; i < text.length; i++) {
      var t = cur + text[i];
      if (ctx.measureText(t).width > maxW && cur.length > 0) { lines.push(cur); cur = text[i]; } else { cur = t; }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function exportPng() {
    if (!lastResult || !lastResult.ok) return;
    var inp = lastResult.input;
    var c = lastResult.current;
    var W = 1080, H = 1350;
    var canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#f1f6f9';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#0e5a8a';
    ctx.fillRect(0, 0, W, 224);
    ctx.fillStyle = '#bae6fd';
    ctx.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('住宅给水管路水压阶梯损与管径摩阻体检卡', 64, 72);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('从水表到花洒', 64, 144);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '22px monospace';
    ctx.fillText('入户 ' + inp.inletMpa + ' MPa | 流量 ' + inp.flowLpm + ' L/min | 内径 ' + inp.pipeIdMm + ' mm | 管长 ' + inp.pipeLenM + ' m', 64, 192);

    var vBg = c.tone === 'danger' ? '#fde8ea' : (c.tone === 'warn' ? '#fef3dc' : '#dff6eb');
    var vInk = c.tone === 'danger' ? '#b4232c' : (c.tone === 'warn' ? '#a65b0a' : '#147a4c');
    ctx.fillStyle = vBg;
    ctx.fillRect(64, 254, W - 128, 92);
    ctx.fillStyle = vInk;
    ctx.font = 'bold 26px -apple-system, "PingFang SC", sans-serif';
    wrapText(ctx, c.verdictTitle, W - 176).slice(0, 2).forEach(function (ln, idx) {
      ctx.fillText(ln, 88, 294 + idx * 34);
    });

    // 4 loss breakdown cards
    var lossCards = [
      { l: '① 爬升高差静压损 (' + inp.elevM + ' m)', v: fmt(c.lossElevMpa, 3) + ' MPa', s: '每 10m 爬升约损 0.098 MPa' },
      { l: '② 滤芯/热水器设备压降', v: fmt(c.lossDevMpa, 3) + ' MPa', s: '串联水路固定压降' },
      { l: '③ 管道沿程摩阻 (Darcy-Weisbach)', v: fmt(c.lossMajorMpa, 3) + ' MPa', s: '流速 ' + fmt(c.velocityMs, 2) + ' m/s · f=' + fmt(c.frictionF, 4) },
      { l: '④ 弯头局部阻力 (' + inp.fittingsCount + ' 个)', v: fmt(c.lossMinorMpa, 3) + ' MPa', s: '总损 ' + fmt(c.totalLossMpa, 3) + ' MPa · 增压需 ' + (c.deficitMpa > 0 ? fmt(c.pumpHeadM, 1) + 'm' : '0m') }
    ];
    for (var i = 0; i < 4; i++) {
      var bx = 64 + (i % 2) * 488;
      var by = 374 + Math.floor(i / 2) * 144;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx, by, 464, 124);
      ctx.strokeStyle = '#c7d9e6';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, 464, 124);
      ctx.fillStyle = '#4b657a';
      ctx.font = '20px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(lossCards[i].l, bx + 20, by + 35);
      ctx.fillStyle = '#122636';
      ctx.font = 'bold 34px monospace';
      ctx.fillText(lossCards[i].v, bx + 20, by + 82);
      ctx.fillStyle = '#64748b';
      ctx.font = '18px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(lossCards[i].s, bx + 20, by + 110);
    }

    // Pipe size comparison
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(64, 686, W - 128, 514);
    ctx.strokeStyle = '#c7d9e6';
    ctx.strokeRect(64, 686, W - 128, 514);
    ctx.fillStyle = '#122636';
    ctx.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('同等流量 (' + inp.flowLpm + ' L/min) 下常见家装管径表现对比', 90, 732);

    lastResult.sizeTable.forEach(function (r, idx) {
      var ry = 796 + idx * 74;
      ctx.fillStyle = '#122636';
      ctx.font = 'bold 21px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(r.label, 90, ry);
      ctx.fillStyle = '#4b657a';
      ctx.font = '20px monospace';
      ctx.fillText('流速 ' + fmt(r.velocityMs, 2) + ' m/s  |  残压 ' + fmt(r.residualMpa, 3) + ' MPa', 430, ry);
      var st = r.status === 'ok' ? '充沛平稳' : (r.status === 'noisy' ? '够压偏吵' : (r.status === 'weak' ? '水压偏软' : '严重缺压'));
      ctx.fillStyle = r.tone === 'safe' ? '#147a4c' : (r.tone === 'warn' ? '#a65b0a' : '#b4232c');
      ctx.textAlign = 'right';
      ctx.fillText(st, W - 90, ry);
      ctx.textAlign = 'left';
    });

    ctx.fillStyle = '#4b657a';
    ctx.font = '19px -apple-system, "PingFang SC", sans-serif';
    var foot = '声明：默认数值为虚构工程示例，按 20°C 清水单支串联定常管流估算，不含多支路环网或结垢缩径实测。';
    wrapText(ctx, foot, W - 128).slice(0, 2).forEach(function (ln, li) {
      ctx.fillText(ln, 64, 1252 + li * 28);
    });

    canvas.toBlob(function (blob) {
      if (!blob) return;
      triggerDownload(blob, 'meter-to-shower-card.png');
      setStatus('已导出 1080×1350 水压瀑布卡 PNG。');
    }, 'image/png');
  }

  Core.PRESETS.forEach(function (p) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn';
    btn.textContent = p.label;
    btn.title = p.note;
    btn.addEventListener('click', function () {
      lastUndoSnapshot = null;
      els.undoBar.classList.remove('show');
      state = Core.cloneInput(p.input);
      syncInputs();
      recompute(true);
      setStatus('已切换水路场景：' + p.label);
    });
    els.presetBar.appendChild(btn);
  });

  [els.inpInlet, els.inpFlow, els.inpId, els.inpLen, els.inpElev, els.inpFit, els.inpDev, els.inpRough, els.inpTarget].forEach(function (el) {
    el.addEventListener('input', function () { recompute(true); });
    el.addEventListener('change', function () { recompute(true); });
  });

  els.sugList.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-sug-idx]');
    if (!btn || !lastResult || !lastResult.ok) return;
    var sug = lastResult.suggestions[Number(btn.getAttribute('data-sug-idx'))];
    if (!sug || !sug.patch) return;
    lastUndoSnapshot = Core.cloneInput(state);
    lastUndoLabel = sug.title;
    Object.keys(sug.patch).forEach(function (k) { state[k] = sug.patch[k]; });
    syncInputs();
    recompute(true);
    els.undoText.textContent = '已试改：' + lastUndoLabel;
    els.undoBar.classList.add('show');
    setStatus('已试改水路参数并重算。');
  });

  els.btnUndo.addEventListener('click', function () {
    if (!lastUndoSnapshot) return;
    state = Core.cloneInput(lastUndoSnapshot);
    lastUndoSnapshot = null;
    els.undoBar.classList.remove('show');
    syncInputs();
    recompute(true);
    setStatus('已撤销上次试改，恢复原参数。');
  });

  els.sizeBody.addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr[data-idmm]');
    if (!tr) return;
    els.inpId.value = tr.getAttribute('data-idmm');
    recompute(true);
    setStatus('已切至主管内径 ' + tr.getAttribute('data-idmm') + ' mm。');
  });

  els.btnReset.addEventListener('click', function () {
    lastUndoSnapshot = null;
    els.undoBar.classList.remove('show');
    state = Core.cloneInput(Core.DEFAULT_INPUT);
    syncInputs();
    recompute(true);
    setStatus('已恢复默认虚构工程示例。');
  });

  els.btnImportJson.addEventListener('click', function () {
    els.fileImport.value = '';
    els.fileImport.click();
  });

  els.fileImport.addEventListener('change', function () {
    var f = els.fileImport.files && els.fileImport.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result || ''));
        var cand = parsed && parsed.input ? parsed.input : parsed;
        var chk = Core.validateInput(cand);
        if (!chk.ok) {
          setStatus('导入失败：JSON 参数无效（' + chk.errors[0] + '），已保留当前输入。');
          return;
        }
        state = Core.cloneInput(chk.input);
        lastUndoSnapshot = null;
        els.undoBar.classList.remove('show');
        syncInputs();
        recompute(true);
        setStatus('已导入 JSON 备份并重算。');
      } catch (e) {
        setStatus('导入失败：文件不是合法的 JSON 格式，已保留当前输入。');
      }
    };
    reader.readAsText(f, 'utf-8');
  });

  els.btnCsv.addEventListener('click', exportCsv);
  els.btnMd.addEventListener('click', exportMd);
  els.btnJson.addEventListener('click', exportJson);
  els.btnPng.addEventListener('click', exportPng);

  var restored = loadLocal();
  syncInputs();
  recompute(false);
  setStatus(restored ? '已从本机浏览器恢复上次保存的水路配置。' : '当前加载默认虚构工程示例（4分管 13.2 mm 过 18 L/min）。');
})();
