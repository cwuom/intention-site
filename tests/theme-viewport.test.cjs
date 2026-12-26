'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const motion = require('../src/motion-policy.js');

test('theme switches instantly when motion is off, reduced, or the page is hidden', () => {
  for (const options of [{ motion: false }, { reduced: true }, { hidden: true }]) {
    assert.equal(motion.themeMethod({ viewTransition: true, ...options }), 'instant');
  }
});

test('touch devices switch instantly with a ripple instead of a full-page snapshot', () => {
  assert.equal(motion.themeMethod({ viewTransition: true, touch: true }), 'ripple');
  assert.equal(motion.themeMethod({ viewTransition: false, touch: true }), 'ripple');
  assert.equal(motion.themeMethod({ touch: true, reduced: true }), 'instant');
});

test('theme uses a circular view transition when available and a cheap colour wipe otherwise', () => {
  assert.equal(motion.themeMethod({ viewTransition: true }), 'view-transition');
  assert.equal(motion.themeMethod({ viewTransition: false }), 'wipe');
  assert.equal(motion.themeMethod(), 'wipe');
});

test('reveal circle starts at the visible button and covers the farthest corner', () => {
  const viewport = { width: 390, height: 844 };
  const circle = motion.revealCircle({ left: 335, right: 375, top: 16, bottom: 56, width: 40, height: 40 }, viewport);
  assert.deepEqual([circle.x, circle.y], [355, 36]);
  assert.ok(Math.abs(circle.radius - Math.hypot(355, 808)) < 1e-9);
  for (const [x, y] of [[0, 0], [390, 0], [0, 844], [390, 844]]) {
    assert.ok(Math.hypot(x - circle.x, y - circle.y) <= circle.radius + 1e-9);
  }
});

test('reveal circle falls back to the viewport centre when the button is off screen or missing', () => {
  const viewport = { width: 1440, height: 900 };
  for (const rect of [null, { left: 10, right: 50, top: -80, bottom: -40, width: 40, height: 40 }]) {
    const circle = motion.revealCircle(rect, viewport);
    assert.deepEqual([circle.x, circle.y], [720, 450]);
    assert.ok(Math.abs(circle.radius - Math.hypot(720, 450)) < 1e-9);
  }
});
