'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const filename = require('node:path').resolve(__dirname, '../src/motion-policy.js');
let motion;
try { motion = require(filename); } catch {}
test('motion policy module is present', () => assert.ok(motion));
test('missing device hints do not invent a low-end device', () => {
  if (!motion) return;
  assert.equal(motion.tier({}), 'full');
  assert.equal(motion.tier({ cores: 8, memory: 8 }), 'full');
});
test('reduced-motion and constrained devices skip expensive reveals', () => {
  if (!motion) return;
  assert.equal(motion.tier({ reduced: true }), 'off');
  assert.equal(motion.tier({ memory: 2 }), 'lite');
  assert.equal(motion.tier({ cores: 4 }), 'lite');
  assert.equal(motion.tier({ saveData: true }), 'lite');
});
test('replay waits for a full offscreen interval; visible time never rearms', () => {
  if (!motion) return;
  const g = new motion.ReentryGate(2200);
  assert.equal(g.enter(0), true);
  assert.equal(g.enter(9000), false);
  g.leave(10000);
  assert.equal(g.enter(12000), false);
  g.leave(13000);
  assert.equal(g.enter(15200), true);
  assert.equal(g.enter(15300), false);
});
test('repeat leave notifications cannot postpone or reset the timer', () => {
  if (!motion) return;
  const g = new motion.ReentryGate(2200);
  g.enter(0); g.leave(100); g.leave(1000);
  assert.equal(g.enter(2300), true);
});
test('time-based damping is bounded and frame-rate independent', () => {
  if (!motion) return;
  for (const dt of [0, 1/144, 1/60, .5]) {
    const f=motion.damping(dt, 20); assert.ok(f >= 0 && f < 1);
  }
  let x60=0,x120=0;
  for(let i=0;i<60;i++) x60+=(1-x60)*motion.damping(1/60,12);
  for(let i=0;i<120;i++) x120+=(1-x120)*motion.damping(1/120,12);
  assert.ok(Math.abs(x60-x120) < 1e-8);
});
test('moderate scrolling activates depth without a fast-scroll veto', () => {
  assert.equal(motion.scrollStrength(.1), 0);
  assert.ok(motion.scrollStrength(.4) > .5);
  assert.equal(motion.scrollStrength(.65), 1);
  assert.equal(motion.scrollStrength(8), 1);
  assert.equal(motion.scrollStrength(-.65), 1);
  assert.ok(motion.scrollStrength(8, 400) < .002);
});
test('only viewport edges fade, including tall blocks and both directions', () => {
  assert.equal(motion.edgeDepth(250, 650, 900, 64).amount, 0);
  assert.equal(motion.edgeDepth(-200, 1100, 900, 64).amount, 0);
  assert.ok(motion.edgeDepth(860, 950, 900, 64).amount > .9);
  assert.equal(motion.edgeDepth(860, 950, 900, 64).side, 1);
  assert.ok(motion.edgeDepth(0, 100, 900, 64, -1).amount > .9);
  assert.equal(motion.edgeDepth(0, 100, 900, 64, -1).side, -1);
});
test('only the entering edge fades for each scroll direction', () => {
  assert.equal(motion.edgeDepth(0, 100, 900, 64, 1).amount, 0);
  assert.equal(motion.edgeDepth(860, 950, 900, 64, -1).amount, 0);
  assert.equal(motion.edgeDepth(860, 950, 900, 64, 0).amount, 0);
  assert.ok(motion.edgeDepth(860, 950, 900, 64, 1).amount > .9);
  assert.ok(motion.edgeDepth(0, 100, 900, 64, -1).amount > .9);
});
test('depth clears continuously as incoming text reaches the reading area', () => {
  let previous = 1;
  for (let top = 920; top >= 600; top--) {
    const { amount } = motion.edgeDepth(top, top + 60, 900, 64);
    assert.ok(amount <= previous && previous - amount < .012);
    previous = amount;
  }
  assert.equal(previous, 0);
});
test('a normal scroll gains depth within 50ms and settles promptly', () => {
  for (const rate of [60, 120]) {
    let strength = 0;
    for (let frame = 1; frame <= rate / 20; frame++) {
      strength += (motion.scrollStrength(.65) - strength) * motion.damping(1 / rate, 34);
    }
    assert.ok(strength > .8, rate);
    for (let frame = 1; frame <= rate / 2; frame++) {
      const desired = motion.scrollStrength(.65, frame * 1000 / rate);
      strength += (desired - strength) * motion.damping(1 / rate, desired > strength ? 34 : 20);
    }
    assert.ok(strength < .002, rate);
  }
});
