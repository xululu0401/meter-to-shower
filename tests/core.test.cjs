'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../core.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('1. Default 4-fen pipe scenario matches exact Darcy-Weisbach hand derivation and waterfall conservation', () => {
  const res = Core.analyze(Core.DEFAULT_INPUT);
  assert.equal(res.ok, true);
  const c = res.current;

  // Independent fluid mechanics calculation
  const D = 0.0132;
  const Q = 18 / 60000;
  const v = Q / (Math.PI * D * D / 4);
  const Re = v * D / 1.004e-6;
  const f = 0.25 / Math.pow(Math.log10((0.015 / 1000) / (3.7 * D) + 5.74 / Math.pow(Re, 0.9)), 2);
  const dyn = 0.5 * 998.2 * v * v;
  const lElev = (998.2 * 9.80665 * 2.5) / 1e6;
  const lMajor = (f * (24 / D) * dyn) / 1e6;
  const lMinor = (12 * 0.9 * dyn) / 1e6;
  const lDev = 0.06;

  assert.ok(Math.abs(c.velocityMs - v) < 1e-9);
  assert.ok(Math.abs(c.lossElevMpa - lElev) < 1e-9);
  assert.ok(Math.abs(c.lossMajorMpa - lMajor) < 1e-9);
  assert.ok(Math.abs(c.lossMinorMpa - lMinor) < 1e-9);
  assert.ok(Math.abs(c.residualMpa - (0.22 - lElev - lDev - lMajor - lMinor)) < 1e-9);
  // Waterfall conservation
  assert.ok(Math.abs(c.stages[4].val - c.residualMpa) < 1e-9);
  assert.equal(c.status, 'starved');
  assert.equal(c.topBottleneck.key, 'major');
});

test('2. Upgrading pipe ID from 13.2 mm to 21.2 mm dramatically reduces friction loss and restores target pressure', () => {
  const r13 = Core.evaluatePipe(Core.DEFAULT_INPUT, { pipeIdMm: 13.2 });
  const r21 = Core.evaluatePipe(Core.DEFAULT_INPUT, { pipeIdMm: 21.2 });
  assert.ok(r21.lossMajorMpa < r13.lossMajorMpa * 0.15);
  assert.equal(r21.status, 'ok');
  assert.ok(r21.residualMpa > Core.DEFAULT_INPUT.targetMpa);
});

test('3. Negative elevation (roof tank feeding downward) adds static head instead of losing it', () => {
  const r = Core.evaluatePipe(Core.DEFAULT_INPUT, { elevM: -5 });
  assert.ok(r.lossElevMpa < 0);
  const r0 = Core.evaluatePipe(Core.DEFAULT_INPUT, { elevM: 0 });
  assert.ok(r.residualMpa > r0.residualMpa);
});

test('4. Suggestions (upgrade to 1-inch, limit flow, or add booster) genuinely improve pressure as advertised', () => {
  const res = Core.analyze(Core.DEFAULT_INPUT);
  const up21 = res.suggestions.find(s => s.id === 'upgrade_dn32');
  const limFlow = res.suggestions.find(s => s.id === 'limit_flow');
  const pump = res.suggestions.find(s => s.id === 'add_booster');
  assert.ok(up21 && limFlow && pump);

  assert.equal(Core.analyze({ ...Core.DEFAULT_INPUT, ...up21.patch }).current.status, 'ok');
  assert.ok(Core.analyze({ ...Core.DEFAULT_INPUT, ...limFlow.patch }).current.residualMpa >= Core.DEFAULT_INPUT.targetMpa);
  assert.ok(Core.analyze({ ...Core.DEFAULT_INPUT, ...pump.patch }).current.residualMpa >= Core.DEFAULT_INPUT.targetMpa);
});

test('5. Laminar flow branch (Re < 2300) uses exact 64/Re without NaN', () => {
  // Large 40 mm pipe with 2 L/min -> v = 0.0265 m/s, Re = 1056 < 2300
  const r = Core.evaluatePipe({ ...Core.DEFAULT_INPUT, pipeIdMm: 40, flowLpm: 2 });
  assert.ok(r.reynolds < 2300);
  assert.ok(Math.abs(r.frictionF - 64 / r.reynolds) < 1e-9);
});

test('6. Invalid inputs are rejected cleanly', () => {
  const bads = [
    null,
    { ...Core.DEFAULT_INPUT, inletMpa: 0.01 },
    { ...Core.DEFAULT_INPUT, flowLpm: 0 },
    { ...Core.DEFAULT_INPUT, pipeIdMm: 5 },
    { ...Core.DEFAULT_INPUT, pipeLenM: 0 },
    { ...Core.DEFAULT_INPUT, roughMm: 0 },
    { ...Core.DEFAULT_INPUT, elevM: 50 },
    { ...Core.DEFAULT_INPUT, fittingsCount: 1.5 },
    { ...Core.DEFAULT_INPUT, deviceLossMpa: -0.01 },
    { ...Core.DEFAULT_INPUT, targetMpa: 0.5 }
  ];
  for (const b of bads) {
    const r = Core.analyze(b);
    assert.equal(r.ok, false);
    assert.ok(Array.isArray(r.errors) && r.errors.length > 0);
  }
});

test('7. 300 randomized pipe configs obey monotonicity (larger ID => lower friction, higher residual) and exact energy sum', () => {
  const rnd = mulberry32(20261214241);
  for (let i = 0; i < 300; i++) {
    const inp = {
      inletMpa: Math.round((0.10 + rnd() * 0.45) * 100) / 100,
      flowLpm: Math.round((3 + rnd() * 30) * 10) / 10,
      pipeIdMm: Math.round((11 + rnd() * 20) * 10) / 10,
      pipeLenM: Math.round(4 + rnd() * 50),
      roughMm: Math.round((0.005 + rnd() * 0.25) * 1000) / 1000,
      elevM: Math.round((-5 + rnd() * 20) * 10) / 10,
      fittingsCount: Math.floor(rnd() * 25),
      deviceLossMpa: Math.round((rnd() * 0.12) * 100) / 100,
      targetMpa: Math.round((0.05 + rnd() * 0.12) * 100) / 100
    };
    const res = Core.analyze(inp);
    assert.equal(res.ok, true);
    const c = res.current;
    // Exact waterfall conservation
    const sumDelta = c.lossElevMpa + c.lossDevMpa + c.lossMajorMpa + c.lossMinorMpa;
    assert.ok(Math.abs(c.inletMpa - sumDelta - c.residualMpa) < 1e-9);
    // Size table monotonicity: strictly increasing ID => strictly decreasing velocity & pipe loss, strictly increasing residual
    for (let k = 1; k < res.sizeTable.length; k++) {
      assert.ok(res.sizeTable[k].velocityMs < res.sizeTable[k - 1].velocityMs);
      assert.ok(res.sizeTable[k].pipeLossMpa < res.sizeTable[k - 1].pipeLossMpa);
      assert.ok(res.sizeTable[k].residualMpa > res.sizeTable[k - 1].residualMpa);
    }
  }
});
