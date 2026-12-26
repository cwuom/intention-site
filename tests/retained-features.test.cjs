'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const src = name => fs.readFileSync(path.join(root, 'src', name), 'utf8');
const css = ['base', 'sections', 'route', 'demos'].map(name => src(`${name}.css`)).join('\n');

test('kernel and reverse engineering have detailed source-backed groups', () => {
  const data = JSON.parse(src('content.json'));
  assert.ok(data.stacks?.length >= 9, 'nine domains, rather than six generic language rows');
  for (const id of ['kernel', 'reverse', 'usb-kernel']) {
    const group = data.stacks.find(item => item.id === id);
    assert.ok(group && group.tags.length >= 8 && group.sources.length, id);
    for (const locale of ['zh', 'en']) assert.ok(data.locales[locale][`stack.${id}.body`]);
  }
});

test('every stack group is rendered once, ordered from interface down to the processor', () => {
  const page = fs.readFileSync(path.join(path.resolve(root, process.env.SITE_DIR || '_site'), 'index.html'), 'utf8');
  const order = [...page.matchAll(/data-stack="([\w-]+)"/g)].map(match => match[1]);
  const data = JSON.parse(src('content.json'));
  assert.deepEqual([...order].sort(), data.stacks.map(group => group.id).sort());
  assert.equal(order.at(-1), 'virtualization');
  assert.ok(order.indexOf('xposed') < order.indexOf('kernel'));
  // 白字只出现在足够深的底色上
  for (const match of page.matchAll(/class="layer( deep)?" style="--tone:(\d+)%"/g)) {
    if (match[1]) assert.ok(Number(match[2]) >= 84, 'deep layers use a dark enough tone');
    else assert.ok(Number(match[2]) <= 62, 'light layers keep dark text readable');
  }
});

test('theme reveal has a real transition and a non-view-transition fallback', () => {
  const site = src('site.js');
  assert.match(site, /startViewTransition/);
  assert.match(site, /clipPath/);
  assert.match(site, /themeMethod/);
  assert.match(site, /wipeTheme/);
  // 切换主题时必须压住所有过渡，否则颜色过渡会同时启动、拖慢后续每一帧
  assert.match(site, /theme-switching/);
  assert.match(css, /\.theme-switching \*[^{]*\{transition:none!important\}/);
});

test('the hero lens moves with transforms only', () => {
  const site = src('site.js');
  assert.match(css, /\.lens\b/);
  assert.doesNotMatch(site, /xray\.style\.clipPath/);
});

test('scroll-driven motion touches only transform and opacity, and stands down when asked', () => {
  for (const file of ['base.css', 'reverse.css', 'sections.css', 'stage.css', 'route.css', 'sound.css', 'eggs.css', 'hover.css']) {
    const text = src(file);
    for (const [, name] of text.matchAll(/@keyframes ([\w-]+)/g)) {
      const start = text.indexOf(`@keyframes ${name}`), body = text.slice(text.indexOf('{', start) + 1, text.indexOf('}}', start) + 1);
      for (const [, property] of body.matchAll(/[{;]\s*([\w-]+)\s*:/g)) assert.ok(['transform', 'opacity', 'visibility', 'translate', 'scale', 'animation-timing-function'].includes(property), `${file} ${name} ${property}`);
    }
  }
  assert.match(css, /@supports \(animation-timeline:\s*view\(\)\)/);
  assert.match(css, /prefers-reduced-motion:\s*no-preference/);
  assert.match(css, /html:not\(\.paused\)/);
});

test('hover effects leave transform to the scroll animations and hand the demos back on scroll', () => {
  const hover = src('hover.js'), site = src('site.js');
  assert.match(hover, /\(hover:hover\) and \(pointer:fine\)/);
  assert.match(hover, /fine\.matches && canAnimate\(\)/);
  // 只有跟着指针的标签自己用 transform，它不在任何滚动动画里
  assert.deepEqual([...hover.matchAll(/(\w+)\.style\.transform/g)].map(item => item[1]), ['tip']);
  assert.match(site, /scrolledAt = performance\.now\(\); scrubs\.forEach\(item => \{ item\.peek = null; \}\)/);
});

test('demos only run while visible and motion is allowed', () => {
  const site = src('site.js');
  assert.match(site, /function engine\(/);
  assert.match(site, /item\.visible && canAnimate\(\)/);
  assert.match(site, /visibilitychange/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});
