(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AppCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var RHO = 998.2;      // kg/m^3 (water at 20 C)
  var G = 9.80665;      // m/s^2
  var NU = 1.004e-6;    // m^2/s kinematic viscosity at 20 C
  var K_ELBOW = 0.9;    // equivalent loss coefficient per 90-deg elbow/tee

  var DEFAULT_INPUT = {
    inletMpa: 0.22,
    flowLpm: 18,
    pipeIdMm: 13.2,
    pipeLenM: 24,
    roughMm: 0.015,
    elevM: 2.5,
    fittingsCount: 12,
    deviceLossMpa: 0.06,
    targetMpa: 0.10
  };

  var PRESETS = [
    {
      id: 'default_dn20',
      label: '默认虚构示例（4分管13.2mm · 双点同时开18L/min）',
      note: '虚构工程示例：入户 0.22 MPa 看似够用，但 4 分细管过 18 L/min 沿程摩阻直接吃掉一半以上水压',
      input: JSON.parse(JSON.stringify(DEFAULT_INPUT))
    },
    {
      id: 'dn25_remodel',
      label: '全屋6分主管示例（内径16.6mm · 同流量对照）',
      note: '虚构工程示例：同样 18 L/min 换 6 分 PPR 主管，流速降到 1.39 m/s，摩阻暴降三分之二',
      input: {
        inletMpa: 0.22, flowLpm: 18, pipeIdMm: 16.6, pipeLenM: 24,
        roughMm: 0.015, elevM: 2.5, fittingsCount: 12, deviceLossMpa: 0.06, targetMpa: 0.10
      }
    },
    {
      id: 'old_top_floor',
      label: '老小区顶楼示例（低静压0.14MPa · 老旧粗糙管）',
      note: '虚构工程示例：老小区顶楼入户静压偏低且管壁粗糙，单开 10 L/min 花洒即需核算增压扬程',
      input: {
        inletMpa: 0.14, flowLpm: 10, pipeIdMm: 15.0, pipeLenM: 18,
        roughMm: 0.15, elevM: 2.2, fittingsCount: 8, deviceLossMpa: 0.04, targetMpa: 0.10
      }
    },
    {
      id: 'duplex_high',
      label: '复式二楼爬升示例（高差6m · 1寸主管21.2mm）',
      note: '虚构工程示例：二楼花洒爬升 6 m 固定吃掉 0.059 MPa 静压，用 1 寸主管把动压损耗压到最低',
      input: {
        inletMpa: 0.26, flowLpm: 16, pipeIdMm: 21.2, pipeLenM: 28,
        roughMm: 0.015, elevM: 6.0, fittingsCount: 10, deviceLossMpa: 0.05, targetMpa: 0.10
      }
    }
  ];

  function cloneInput(inp) {
    return {
      inletMpa: inp.inletMpa,
      flowLpm: inp.flowLpm,
      pipeIdMm: inp.pipeIdMm,
      pipeLenM: inp.pipeLenM,
      roughMm: inp.roughMm,
      elevM: inp.elevM,
      fittingsCount: inp.fittingsCount,
      deviceLossMpa: inp.deviceLossMpa,
      targetMpa: inp.targetMpa
    };
  }

  function isNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function validateInput(raw) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, errors: ['输入对象为空或格式不正确'] };
    }
    var errors = [];
    var inletMpa = Number(raw.inletMpa);
    if (!isNum(inletMpa) || inletMpa < 0.05 || inletMpa > 0.80) {
      errors.push('入户水表动压须在 0.05 到 0.80 MPa 之间');
    }
    var flowLpm = Number(raw.flowLpm);
    if (!isNum(flowLpm) || flowLpm < 2 || flowLpm > 45) {
      errors.push('同时开启总流量须在 2 到 45 L/min 之间');
    }
    var pipeIdMm = Number(raw.pipeIdMm);
    if (!isNum(pipeIdMm) || pipeIdMm < 10 || pipeIdMm > 40) {
      errors.push('供水管实际内径须在 10 到 40 mm 之间');
    }
    var pipeLenM = Number(raw.pipeLenM);
    if (!isNum(pipeLenM) || pipeLenM < 2 || pipeLenM > 100) {
      errors.push('水表至花洒等效管长须在 2 到 100 m 之间');
    }
    var roughMm = Number(raw.roughMm);
    if (!isNum(roughMm) || roughMm < 0.001 || roughMm > 1.0) {
      errors.push('管壁粗糙度须在 0.001 到 1.0 mm 之间');
    }
    var elevM = Number(raw.elevM);
    if (!isNum(elevM) || elevM < -10 || elevM > 40) {
      errors.push('水表到花洒爬升高度须在 -10 到 40 m 之间');
    }
    var fittingsCount = Number(raw.fittingsCount);
    if (!isNum(fittingsCount) || !Number.isInteger(fittingsCount) || fittingsCount < 0 || fittingsCount > 40) {
      errors.push('90°弯头/三通等效数量须为 0 到 40 的整数');
    }
    var deviceLossMpa = Number(raw.deviceLossMpa);
    if (!isNum(deviceLossMpa) || deviceLossMpa < 0 || deviceLossMpa > 0.30) {
      errors.push('串联净水/热水器等设备总压降须在 0 到 0.30 MPa 之间');
    }
    var targetMpa = Number(raw.targetMpa);
    if (!isNum(targetMpa) || targetMpa < 0.03 || targetMpa > 0.30) {
      errors.push('花洒目标工作动压须在 0.03 到 0.30 MPa 之间');
    }

    if (errors.length > 0) {
      return { ok: false, errors: errors };
    }
    return {
      ok: true,
      errors: [],
      input: {
        inletMpa: inletMpa,
        flowLpm: flowLpm,
        pipeIdMm: pipeIdMm,
        pipeLenM: pipeLenM,
        roughMm: roughMm,
        elevM: elevM,
        fittingsCount: fittingsCount,
        deviceLossMpa: deviceLossMpa,
        targetMpa: targetMpa
      }
    };
  }

  function frictionFactor(re, relRough) {
    if (re < 2300) {
      return 64 / Math.max(1, re);
    }
    var term = relRough / 3.7 + 5.74 / Math.pow(re, 0.9);
    var denom = Math.log10(term);
    return 0.25 / (denom * denom);
  }

  function mpaToMeters(mpa) {
    return (mpa * 1e6) / (RHO * G);
  }

  function evaluatePipe(inp, overrides) {
    var inlet = (overrides && overrides.inletMpa != null) ? overrides.inletMpa : inp.inletMpa;
    var flow = (overrides && overrides.flowLpm != null) ? overrides.flowLpm : inp.flowLpm;
    var idMm = (overrides && overrides.pipeIdMm != null) ? overrides.pipeIdMm : inp.pipeIdMm;
    var lenM = (overrides && overrides.pipeLenM != null) ? overrides.pipeLenM : inp.pipeLenM;
    var rough = (overrides && overrides.roughMm != null) ? overrides.roughMm : inp.roughMm;
    var elev = (overrides && overrides.elevM != null) ? overrides.elevM : inp.elevM;
    var fit = (overrides && overrides.fittingsCount != null) ? overrides.fittingsCount : inp.fittingsCount;
    var devLoss = (overrides && overrides.deviceLossMpa != null) ? overrides.deviceLossMpa : inp.deviceLossMpa;
    var target = inp.targetMpa;

    var D = idMm / 1000;
    var Q = flow / 60000; // m^3/s
    var area = Math.PI * D * D / 4;
    var vel = Q / area;
    var re = (vel * D) / NU;
    var relRough = (rough / 1000) / D;
    var f = frictionFactor(re, relRough);
    var dynHeadPa = 0.5 * RHO * vel * vel;

    var lossElevMpa = (RHO * G * elev) / 1e6;
    var lossDevMpa = devLoss;
    var lossMajorMpa = (f * (lenM / D) * dynHeadPa) / 1e6;
    var lossMinorMpa = (fit * K_ELBOW * dynHeadPa) / 1e6;
    var totalLossMpa = lossElevMpa + lossDevMpa + lossMajorMpa + lossMinorMpa;
    var residualMpa = inlet - totalLossMpa;

    var deficitMpa = Math.max(0, target - residualMpa);
    var pumpHeadM = mpaToMeters(deficitMpa);
    var highVelWarn = vel > 2.0;

    // Identify biggest positive loss component
    var comps = [
      { key: 'elev', name: '爬升静压损', mpa: lossElevMpa },
      { key: 'dev', name: '滤芯/热水器设备压降', mpa: lossDevMpa },
      { key: 'major', name: '管道沿程摩阻', mpa: lossMajorMpa },
      { key: 'minor', name: '弯头/三通局部阻力', mpa: lossMinorMpa }
    ];
    var topComp = comps[0];
    for (var i = 1; i < comps.length; i++) {
      if (comps[i].mpa > topComp.mpa) topComp = comps[i];
    }

    // Solve max flow that maintains residualMpa >= target via binary search on [0.5, 45]
    var lo = 0.5, hi = 45;
    var maxFlowOk = 0;
    if (inlet - lossElevMpa - lossDevMpa >= target) {
      for (var iter = 0; iter < 30; iter++) {
        var mid = 0.5 * (lo + hi);
        var qm = mid / 60000;
        var vm = qm / area;
        var rem = (vm * D) / NU;
        var fm = frictionFactor(rem, relRough);
        var dyn = 0.5 * RHO * vm * vm;
        var resM = inlet - lossElevMpa - lossDevMpa - (fm * (lenM / D) * dyn + fit * K_ELBOW * dyn) / 1e6;
        if (resM >= target) {
          maxFlowOk = mid;
          lo = mid;
        } else {
          hi = mid;
        }
      }
    }

    var status;
    var tone;
    var verdictTitle;
    if (residualMpa <= 0) {
      status = 'starved';
      tone = 'danger';
      verdictTitle = '压降超过入户压力：无法维持 ' + flow + ' L/min（差 ' + deficitMpa.toFixed(3) + ' MPa 达舒适线）';
    } else if (residualMpa < target - 1e-6) {
      status = 'weak';
      tone = 'warn';
      verdictTitle = '花洒水压偏软：剩余 ' + residualMpa.toFixed(3) + ' MPa（低于 ' + target.toFixed(2) + ' MPa，缺 ' + deficitMpa.toFixed(3) + ' MPa）';
    } else if (highVelWarn) {
      status = 'noisy';
      tone = 'warn';
      verdictTitle = '水压达标（余 ' + residualMpa.toFixed(3) + ' MPa），但管内流速 ' + vel.toFixed(2) + ' m/s 偏高易出啸叫';
    } else {
      status = 'ok';
      tone = 'safe';
      verdictTitle = '花洒水压充沛：剩余 ' + residualMpa.toFixed(3) + ' MPa（' + (residualMpa * 10).toFixed(2) + ' bar），流速 ' + vel.toFixed(2) + ' m/s 平稳';
    }

    // Waterfall nodes (cumulative remaining MPa at each stage)
    var s0 = inlet;
    var s1 = s0 - lossElevMpa;
    var s2 = s1 - lossDevMpa;
    var s3 = s2 - lossMajorMpa;
    var s4 = s3 - lossMinorMpa;

    return {
      inletMpa: inlet,
      flowLpm: flow,
      pipeIdMm: idMm,
      velocityMs: vel,
      reynolds: re,
      frictionF: f,
      lossElevMpa: lossElevMpa,
      lossDevMpa: lossDevMpa,
      lossMajorMpa: lossMajorMpa,
      lossMinorMpa: lossMinorMpa,
      totalLossMpa: totalLossMpa,
      residualMpa: residualMpa,
      deficitMpa: deficitMpa,
      pumpHeadM: pumpHeadM,
      highVelWarn: highVelWarn,
      topBottleneck: topComp,
      maxFlowOkLpm: maxFlowOk,
      stages: [
        { label: '入户水表', val: s0, delta: 0 },
        { label: '扣爬升高差', val: s1, delta: -lossElevMpa },
        { label: '过净水/热水器', val: s2, delta: -lossDevMpa },
        { label: '过直管摩阻', val: s3, delta: -lossMajorMpa },
        { label: '过弯头→花洒', val: s4, delta: -lossMinorMpa }
      ],
      status: status,
      tone: tone,
      verdictTitle: verdictTitle
    };
  }

  function buildSuggestions(inp, cur) {
    var list = [];
    // 1. Upgrade pipe ID to 6-fen (16.6mm) or 1-inch (21.2mm)
    if (cur.status !== 'ok' && inp.pipeIdMm < 16.4) {
      var up16 = evaluatePipe(inp, { pipeIdMm: 16.6 });
      var r16Txt = up16.residualMpa > 0 ? ('剩余水压升至 ' + up16.residualMpa.toFixed(3) + ' MPa') : ('沿程摩阻暴降至 ' + up16.lossMajorMpa.toFixed(3) + ' MPa');
      list.push({
        id: 'upgrade_dn25',
        title: '主管换 6 分 PPR（内径 16.6 mm）：' + r16Txt,
        summary: '流速从 ' + cur.velocityMs.toFixed(2) + ' 降至 ' + up16.velocityMs.toFixed(2) + ' m/s，沿程摩阻从 ' + cur.lossMajorMpa.toFixed(3) + ' 降至 ' + up16.lossMajorMpa.toFixed(3) + ' MPa。',
        patch: { pipeIdMm: 16.6 }
      });
    }
    if (cur.status !== 'ok' && inp.pipeIdMm < 20.8) {
      var up21 = evaluatePipe(inp, { pipeIdMm: 21.2 });
      var r21Txt = up21.residualMpa > 0 ? ('剩余水压升至 ' + up21.residualMpa.toFixed(3) + ' MPa') : ('沿程摩阻降至 ' + up21.lossMajorMpa.toFixed(3) + ' MPa');
      list.push({
        id: 'upgrade_dn32',
        title: '主管换 1 寸 PPR（内径 21.2 mm）：' + r21Txt,
        summary: '大管径大幅释放沿程与弯头动压损（合计仅 ' + (up21.lossMajorMpa + up21.lossMinorMpa).toFixed(3) + ' MPa），流速降至 ' + up21.velocityMs.toFixed(2) + ' m/s。',
        patch: { pipeIdMm: 21.2 }
      });
    }
    // 2. Reduce simultaneous flow to maxFlowOkLpm if >= 6 L/min
    if ((cur.status === 'starved' || cur.status === 'weak') && cur.maxFlowOkLpm >= 6 && cur.maxFlowOkLpm < inp.flowLpm - 1) {
      var safeFlow = Math.floor(cur.maxFlowOkLpm);
      var afterFlow = evaluatePipe(inp, { flowLpm: safeFlow });
      list.push({
        id: 'limit_flow',
        title: '不改管路：错峰用水把同时流量压到 ' + safeFlow + ' L/min',
        summary: '洗澡时不与厨房/洗衣机同开，流速降为 ' + afterFlow.velocityMs.toFixed(2) + ' m/s，花洒剩余动压回到 ' + afterFlow.residualMpa.toFixed(3) + ' MPa。',
        patch: { flowLpm: safeFlow }
      });
    }
    // 3. Add booster pump only if achievable within normal household inlet limit (<= 0.80 MPa)
    if (cur.deficitMpa > 0.005) {
      var boostMpa = Math.ceil((cur.deficitMpa + 0.01) * 100) / 100;
      var newInlet = Math.round((inp.inletMpa + boostMpa) * 100) / 100;
      if (newInlet <= 0.80 && newInlet > inp.inletMpa) {
        var afterPump = evaluatePipe(inp, { inletMpa: newInlet });
        list.push({
          id: 'add_booster',
          title: '入户加增压泵（增压 +' + boostMpa.toFixed(2) + ' MPa / 约 ' + Math.ceil(mpaToMeters(boostMpa)) + ' 米扬程）',
          summary: '把表后动压提到 ' + newInlet.toFixed(2) + ' MPa 后，花洒末端可达 ' + afterPump.residualMpa.toFixed(3) + ' MPa' + (afterPump.highVelWarn ? '（注意细管流速仍偏高）' : '') + '。',
          patch: { inletMpa: newInlet }
        });
      }
    }
    return list;
  }

  function analyze(rawInput) {
    var val = validateInput(rawInput);
    if (!val.ok) {
      return { ok: false, errors: val.errors };
    }
    var inp = val.input;
    var cur = evaluatePipe(inp);

    var pipeSizes = [
      { label: '4 分 PPR (DN20 · 13.2mm)', idMm: 13.2 },
      { label: '细 6 分/旧管 (15.0mm)', idMm: 15.0 },
      { label: '6 分 PPR (DN25 · 16.6mm)', idMm: 16.6 },
      { label: '1 寸 PPR (DN32 · 21.2mm)', idMm: 21.2 },
      { label: '1.2 寸主管 (DN40 · 26.6mm)', idMm: 26.6 }
    ];
    var sizeTable = pipeSizes.map(function (s) {
      var r = evaluatePipe(inp, { pipeIdMm: s.idMm });
      return {
        label: s.label,
        idMm: s.idMm,
        velocityMs: r.velocityMs,
        pipeLossMpa: r.lossMajorMpa + r.lossMinorMpa,
        residualMpa: r.residualMpa,
        status: r.status,
        tone: r.tone
      };
    });

    var suggestions = buildSuggestions(inp, cur);

    return {
      ok: true,
      input: inp,
      current: cur,
      sizeTable: sizeTable,
      suggestions: suggestions
    };
  }

  return {
    DEFAULT_INPUT: DEFAULT_INPUT,
    PRESETS: PRESETS,
    cloneInput: cloneInput,
    frictionFactor: frictionFactor,
    mpaToMeters: mpaToMeters,
    validateInput: validateInput,
    evaluatePipe: evaluatePipe,
    analyze: analyze
  };
}));
