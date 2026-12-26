(function (root) {
  'use strict';
  function tier({ reduced = false, memory = 0, cores = 0, saveData = false } = {}) {
    if (reduced) return 'off';
    if (saveData || (memory > 0 && memory <= 4) || (cores > 0 && cores <= 4)) return 'lite';
    return 'full';
  }
  class ReentryGate {
    constructor(delay = 2200) { this.delay = delay; this.seen = false; this.inside = false; this.leftAt = null; }
    enter(now) {
      if (this.inside) return false;
      const replay = !this.seen || (this.leftAt !== null && now - this.leftAt >= this.delay);
      this.inside = true; this.seen = true; this.leftAt = null;
      return replay;
    }
    leave(now) {
      if (!this.inside) return;
      this.inside = false; this.leftAt = now;
    }
  }
  function damping(dt, rate) { return 1 - Math.exp(-Math.max(0, Math.min(dt, 1 / 30)) * rate); }
  function smoothstep(value) {
    const x = Math.max(0, Math.min(1, value));
    return x * x * (3 - 2 * x);
  }
  function scrollStrength(speed, idle = 0) {
    return smoothstep((Math.abs(speed) - .12) / .53) * Math.exp(-Math.max(0, idle - 48) / 55);
  }
  function edgeDepth(top, bottom, viewport, inset = 0, direction = 1) {
    const band = Math.max(90, Math.min(150, viewport * .16));
    const anchor = Math.min(Math.max(0, bottom - top) * .5, 56);
    const above = 1 - smoothstep((bottom - anchor - inset) / band);
    const below = 1 - smoothstep((viewport - top - anchor) / band);
    return { amount: direction === 0 ? 0 : direction < 0 ? above : below, side: direction < 0 ? -1 : 1 };
  }
  // 主题切换：动效关闭、系统减少动效或页面隐藏时直接切换，不支持 View Transition 时退化为颜色渐变
  // 桌面有 View Transition 就用圆形揭示；触屏的整页快照在手机 GPU 上代价太高，
  // 改为直接切换并在按钮处放一圈涟漪；都不行时用纯色圆擦除，不给每个元素加颜色过渡
  function themeMethod({ motion = true, reduced = false, hidden = false, viewTransition = false, touch = false } = {}) {
    if (!motion || reduced || hidden) return 'instant';
    if (touch) return 'ripple';
    return viewTransition ? 'view-transition' : 'wipe';
  }
  // 圆形揭示从按钮中心展开；按钮不在视口内时从视口中心展开，半径覆盖最远的角
  function revealCircle(rect, viewport) {
    const visible = Boolean(rect) && rect.bottom > 0 && rect.top < viewport.height && rect.right > 0 && rect.left < viewport.width;
    const x = visible ? rect.left + rect.width / 2 : viewport.width / 2;
    const y = visible ? rect.top + rect.height / 2 : viewport.height / 2;
    return { x, y, radius: Math.hypot(Math.max(x, viewport.width - x), Math.max(y, viewport.height - y)) };
  }
  const api = { tier, ReentryGate, damping, scrollStrength, edgeDepth, themeMethod, revealCircle };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IntentionMotionPolicy = api;
})(typeof window === 'undefined' ? globalThis : window);
