/* 悬停：只有鼠标和触控板才有。上半段是几样公用的零件，演示里也会用到；下半段是各个栏目的效果。
   位移都写在 translate、scale、rotate 上，transform 留给滚动动画；关掉动效以后只留颜色变化 */
(function () {
  'use strict';
  const { $, $$, t, canAnimate, policy, hero } = window.IntentionApp;
  const fine = matchMedia('(hover:hover) and (pointer:fine)');
  const able = () => fine.matches && canAnimate();
  const mouse = event => event.pointerType !== 'touch';
  const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
  const make = (tag, name) => { const node = document.createElement(tag); node.className = name; node.setAttribute('aria-hidden', 'true'); return node; };

  /* 所有效果共用一个循环：每帧先读位置，再一起画，没有东西在动就停下 */
  const reads = new Set(), steps = new Set(), resets = [];
  let frame = 0, last = 0;
  function loop(now) {
    const dt = Math.min(.032, (now - (last || now - 16)) / 1000);
    last = now; frame = 0;
    const todo = Array.from(reads);
    reads.clear();
    todo.forEach(read => read());
    steps.forEach(step => { if (!step(dt, now)) steps.delete(step); });
    if (steps.size || reads.size) frame = requestAnimationFrame(loop); else last = 0;
  }
  const wake = () => { if (!frame) frame = requestAnimationFrame(loop); };
  const run = step => { steps.add(step); wake(); };
  window.addEventListener('intention:motion', () => { if (!canAnimate()) resets.forEach(reset => reset()); });

  /* 滚动时浏览器会补发坐标不变的移动事件，那不算用户在动 */
  let lastX = -1, lastY = -1, moved = false;
  window.addEventListener('pointermove', event => { moved = event.clientX !== lastX || event.clientY !== lastY; lastX = event.clientX; lastY = event.clientY; }, { capture: true, passive: true });

  /* 指针在一块区域里的位置，横竖都换算成 0 到 1 */
  function track(area, { move, leave }) {
    let inside = false;
    const read = () => {
      if (!inside) return;
      const box = area.getBoundingClientRect();
      move({ x: (lastX - box.left) / box.width, y: (lastY - box.top) / box.height, box });
    };
    const out = () => { if (!inside) return; inside = false; if (leave) leave(); };
    area.addEventListener('pointermove', event => { if (!mouse(event) || !moved || !able()) return; inside = true; reads.add(read); wake(); }, { passive: true });
    area.addEventListener('pointerleave', out);
    resets.push(out);
  }

  /* 一组弹簧：to 是目标，动起来以后每帧把当前值交给 paint */
  function springs(count, paint, { k = 190, c = 15 } = {}) {
    const now = new Float32Array(count), speed = new Float32Array(count), to = new Float32Array(count);
    const step = dt => {
      let moving = false;
      for (let i = 0; i < count; i++) {
        speed[i] += ((to[i] - now[i]) * k - speed[i] * c) * dt;
        now[i] += speed[i] * dt;
        if (Math.abs(speed[i]) > .01 || Math.abs(to[i] - now[i]) > .002) moving = true; else { now[i] = to[i]; speed[i] = 0; }
      }
      paint(now);
      return moving;
    };
    const go = () => run(step);
    return { now, to, go, zero() { to.fill(0); if (canAnimate()) go(); else { now.fill(0); speed.fill(0); paint(now); } } };
  }

  /* 一排东西像琴弦：离指针近的抬得高，移开以后弹回去。
     默认按次序等距排；spots 为 true 时量出每一个的实际位置，折行也对得上 */
  function strings(area, nodes, paint, { reach = 1.5, spots = false, feel, tell } = {}) {
    // 没变的不重画，一排里通常只有指针旁边几个在动
    const drawn = nodes.map(() => 0);
    const field = springs(nodes.length, values => nodes.forEach((node, i) => { const v = Math.abs(values[i]) < .004 ? 0 : Math.round(values[i] * 250) / 250; if (v !== drawn[i]) { drawn[i] = v; paint(node, v, i); } }), feel);
    let places = null;
    track(area, {
      move({ x, y, box }) {
        if (spots) {
          places = places || nodes.map(node => { const own = node.getBoundingClientRect(); return [(own.left + own.right) / 2 - box.left, (own.top + own.bottom) / 2 - box.top]; });
          places.forEach(([cx, cy], i) => { field.to[i] = Math.exp(-(Math.pow(x * box.width - cx, 2) + Math.pow(y * box.height - cy, 2)) / (reach * reach)); });
        } else {
          const at = x * nodes.length - .5;
          for (let i = 0; i < nodes.length; i++) field.to[i] = Math.exp(-Math.pow((i - at) / reach, 2));
        }
        if (tell) tell(clamp(Math.floor(x * nodes.length), 0, nodes.length - 1), x, y);
        field.go();
      },
      leave() { places = null; field.zero(); if (tell) tell(-1); }
    });
  }

  /* 几层东西跟着指针转一点角度，远近不同，挪的距离也不同。layers 每项是 [元素, 角度, 位移] */
  function tilt(area, layers) {
    const field = springs(2, ([x, y]) => {
      const size = Math.hypot(x, y);
      layers.forEach(([node, turn, shift]) => {
        node.style.rotate = size < .003 ? '' : `${(-y / size).toFixed(3)} ${(x / size).toFixed(3)} 0 ${(size * turn).toFixed(2)}deg`;
        node.style.translate = size < .003 ? '' : `${(x * shift).toFixed(2)}px ${(y * shift).toFixed(2)}px`;
      });
    }, { k: 130, c: 15 });
    track(area, { move({ x, y }) { field.to[0] = x * 2 - 1; field.to[1] = y * 2 - 1; field.go(); }, leave: field.zero });
  }

  /* 说的是同一件事的几处一起亮，其余的暗下去 */
  function link(area, nodes, key) {
    let on = null;
    const set = value => {
      if (value === on) return;
      on = value;
      area.classList.toggle('linking', value !== null);
      nodes.forEach(node => node.classList.toggle('hot', value !== null && key(node) === value));
    };
    area.addEventListener('pointerover', event => { if (!mouse(event)) return; const node = nodes.find(item => item.contains(event.target)); set(node ? key(node) : null); });
    area.addEventListener('pointerleave', () => set(null));
  }

  /* 跟着指针的小标签：可以一直显示读数，也可以只提示一次怎么玩 */
  const tip = make('div', 'tip');
  document.body.append(tip);
  const spot = { x: 0, y: 0, on: false, timer: 0, w: 0, h: 0 };
  const placeTip = dt => {
    const k = canAnimate() ? policy.damping(dt, 22) : 1;
    const tx = lastX + spot.w + 30 > innerWidth ? lastX - spot.w - 14 : lastX + 16, ty = lastY + spot.h + 34 > innerHeight ? lastY - spot.h - 14 : lastY + 20;
    spot.x += (tx - spot.x) * k; spot.y += (ty - spot.y) * k;
    tip.style.transform = `translate3d(${spot.x.toFixed(1)}px,${spot.y.toFixed(1)}px,0)`;
    return spot.on;
  };
  function say(words) {
    clearTimeout(spot.timer);
    if (tip.textContent !== words) { tip.textContent = words; spot.w = tip.offsetWidth; spot.h = tip.offsetHeight; }
    if (spot.on) return;
    spot.on = true; spot.x = lastX + 16; spot.y = lastY + 20;
    tip.classList.add('on');
    run(placeTip);
  }
  function hush() { clearTimeout(spot.timer); spot.on = false; tip.classList.remove('on'); }
  resets.push(hush);
  window.addEventListener('scroll', () => { if (spot.on) hush(); }, { passive: true });
  function cue(area, words) {
    let told = false;
    area.addEventListener('pointermove', event => {
      if (told || !mouse(event) || !moved || !able()) return;
      told = true;
      say(words);
      spot.timer = setTimeout(hush, 2400);
    }, { passive: true });
    area.addEventListener('pointerleave', () => { if (told && spot.on) hush(); });
  }

  /* 数字从左到右一位位停下来。中途被在线数据改掉就让给新的 */
  const rolling = new WeakSet();
  function roll(node) {
    if (rolling.has(node) || node.children.length || !/\d/.test(node.textContent) || !able()) return;
    rolling.add(node);
    const text = node.textContent, width = node.offsetWidth;
    let shown = text, spent = 0, next = 0;
    node.style.minWidth = `${width}px`;
    run(dt => {
      if (node.textContent !== shown) { node.style.minWidth = ''; rolling.delete(node); return false; }
      spent += dt * 1000;
      const done = Math.floor((spent - 120) / 70);
      if (done >= text.length || !canAnimate()) { node.textContent = text; node.style.minWidth = ''; rolling.delete(node); return false; }
      if (spent < next) return true;
      next = spent + 42;
      shown = Array.from(text).map((char, i) => i > done && /\d/.test(char) ? Math.floor(Math.random() * 10) : char).join('');
      node.textContent = shown;
      return true;
    });
  }
  const rollOn = (areas, find) => areas.forEach(area => area.addEventListener('pointerenter', event => { if (mouse(event)) find(area).forEach(roll); }));

  window.IntentionApp.hover = { track, springs, strings, tilt, link, say, hush, cue, roll, rollOn, run, make, clamp, able };
  if (!fine.matches) { curve(); return; }

  /* 作品开场的大字：指针经过的那几个字母往上拉长，像拨过一排琴键。
     大字会随窗口重排，每次进来先看字母是不是还是原来那些 */
  $$('.plate-big').forEach(big => {
    let letters = [], places = [], field = null;
    const arm = () => {
      const now = $$('i', big);
      if (now[0] === letters[0]) return;
      letters = now; places = now.map(node => [node.offsetLeft + node.offsetWidth / 2, node.offsetTop + node.offsetHeight / 2]);
      field = springs(now.length, values => now.forEach((node, k) => { node.style.scale = Math.abs(values[k]) < .003 ? '' : `1 ${(1 + values[k] * .2).toFixed(4)}`; }), { k: 170, c: 11 });
    };
    track(big, {
      move({ x, y }) {
        arm();
        const reach = parseFloat(getComputedStyle(big).fontSize) * .42, w = big.offsetWidth, h = big.offsetHeight;
        places.forEach(([cx, cy], k) => { field.to[k] = Math.exp(-(Math.pow((x * w - cx) / reach, 2) + Math.pow((y * h - cy) / (reach * 2.4), 2))); });
        field.go();
      },
      leave() { if (field) field.zero(); }
    });
  });

  /* 按钮：颜色从指针进来的地方漫开，再朝离开的地方收回去 */
  const filled = '.button,.ag-trip,.pb-run,.wk-run,.kn-run,.cc-verify,.fc-clean-run';
  const flood = event => {
    const button = event.target.closest && event.target.closest(filled);
    if (!button || button.contains(event.relatedTarget)) return;
    const box = button.getBoundingClientRect();
    button.style.setProperty('--mx', `${(event.clientX - box.left).toFixed(0)}px`);
    button.style.setProperty('--my', `${(event.clientY - box.top).toFixed(0)}px`);
  };
  document.addEventListener('pointerover', flood, { passive: true });
  document.addEventListener('pointerout', flood, { passive: true });

  /* 顶栏和分类：一条线滑到指着的那一项，移开后回到当前项 */
  function underline(box, items, attribute) {
    const ink = make('i', 'ink-line');
    let over = null;
    const place = () => {
      const node = over || items.find(item => item.getAttribute(attribute) === 'true');
      ink.style.opacity = node ? 1 : 0;
      if (!node) return;
      ink.style.translate = `${node.offsetLeft}px ${node.offsetTop + node.offsetHeight}px`;
      ink.style.scale = `${node.offsetWidth} 1`;
    };
    box.append(ink);
    box.classList.add('inked');
    items.forEach(item => item.addEventListener('pointerenter', event => { if (mouse(event)) { over = item; place(); } }));
    box.addEventListener('pointerleave', () => { over = null; place(); });
    new MutationObserver(place).observe(box, { attributes: true, attributeFilter: [attribute], subtree: true });
    window.addEventListener('resize', place, { passive: true });
    if (document.fonts) document.fonts.ready.then(place);
    place();
  }
  if (window.MutationObserver) {
    underline($('.site-nav'), $$('.site-nav a'), 'aria-current');
    underline($('.filters'), $$('.filters button'), 'aria-pressed');
  }

  /* 列表：一块底色在各行之间滑，指到哪行就停在哪行 */
  function glide(box, rows) {
    const slab = make('i', 'glide');
    let current = null;
    box.prepend(slab);
    box.classList.add('glides');
    const cut = (row, squeeze) => {
      const outer = slab.getBoundingClientRect(), own = row.getBoundingClientRect(), half = squeeze ? own.height / 2 : 0;
      return `inset(${(own.top - outer.top + half).toFixed(1)}px ${(outer.right - own.right - 14).toFixed(1)}px ${(outer.bottom - own.bottom + half).toFixed(1)}px ${(own.left - outer.left - 14).toFixed(1)}px round 9px)`;
    };
    box.addEventListener('pointerover', event => {
      const row = mouse(event) && event.target.closest(rows);
      if (!row || row === current) return;
      if (!current) { slab.style.transition = 'none'; slab.style.clipPath = cut(row, true); void slab.offsetWidth; slab.style.transition = ''; }
      current = row;
      slab.classList.add('on');
      slab.style.clipPath = cut(row, false);
    });
    box.addEventListener('pointerleave', () => { if (!current) return; if (current.isConnected) slab.style.clipPath = cut(current, true); slab.classList.remove('on'); current = null; });
  }
  glide($('.worklog'), '.worklog-list a');
  glide($('.contact-links'), '.contact-row,.channel');

  /* 首屏：指针两边的线被拨起来，越近越高。线正在生长或者被点响的时候不插手 */
  if (hero) {
    const { lines, read, paint } = hero;
    const field = springs(1, ([lift]) => {
      if (lines.busy || !lines.path) return;
      const { at, reach } = field;
      paint(lift < .004 ? null : x => 1 + lift * Math.exp(-Math.pow((x - at) / reach, 2)));
    }, { k: 90, c: 13 });
    const box = $('.hero'), radius = $('.lens');
    track(box, {
      move() {
        read();
        if (!lines.path) return;
        const art = lines.path.ownerSVGElement.getBoundingClientRect(), near = clamp(1 - (art.top - lastY) / (innerHeight * .3));
        field.at = (lastX - art.left) / art.width * lines.width;
        field.reach = radius.offsetWidth * 1.05 / art.width * lines.width;
        field.to[0] = near * .62;
        field.go();
      },
      leave: field.zero
    });
    rollOn($$('.hero-numbers a'), area => $$('strong', area));
    rollOn([$('.hero-legend')], area => $$('strong', area));
  }

  /* 大标题：指到的字往上挑，露出它的 UTF-8 字节 */
  const encoder = new TextEncoder();
  $$('.split').forEach(title => {
    const chars = $$('.ch', title);
    chars.forEach(node => { node.dataset.hex = Array.from(encoder.encode(node.textContent), byte => byte.toString(16).toUpperCase().padStart(2, '0')).join(' '); });
    strings(title, chars, (node, v, i) => {
      node.style.translate = v ? `0 ${(-v * .2).toFixed(3)}em` : '';
      node.style.rotate = v ? `${(v * (i % 2 ? 4 : -4)).toFixed(2)}deg` : '';
      node.style.setProperty('--v', v > .55 ? ((v - .55) / .45).toFixed(2) : 0);
    }, { spots: true, reach: 70, feel: { k: 210, c: 13 } });
  });

  /* 指针扫过的字变回字节，过一会儿再变回来 */
  function flash(node, name) {
    clearTimeout(node.flashTimer);
    node.classList.add(name);
    node.addEventListener('pointerleave', () => { node.flashTimer = setTimeout(() => node.classList.remove(name), 420); }, { once: true });
  }
  $$('.dive-stage .dc').forEach(node => node.addEventListener('pointerenter', event => { if (mouse(event) && able()) flash(node, 'raw'); }));
  $$('#byte-grid button').forEach(node => node.addEventListener('pointerenter', event => {
    if (!mouse(event) || !able() || node.classList.contains('to-hex') || node.classList.contains('to-char')) return;
    flash(node, Number(getComputedStyle($('.byte-ch', node)).opacity) > .5 ? 'to-hex' : 'to-char');
  }));

  /* 停下来的大数字，指到的时候重新数一遍 */
  rollOn($$('.case'), area => $$('.case-figure strong', area));
  rollOn($$('.np-num,.np-spec div,.vs-speed div,.pair,.rs-bars li,.channel,.rs-ends'), area => $$('strong,b,dt,.pair-from', area));

  /* 路线图：一个点贴着线走，靠近哪个节点就点亮哪个 */
  const map = $('.rm-map');
  if (map) {
    const rider = make('i', 'rm-rider'), nodes = $$('.rm-node', map);
    const read = path => Array.from(path.getAttribute('d').matchAll(/(-?[\d.]+) (-?[\d.]+)/g), item => [Number(item[1]), Number(item[2])]);
    const roads = $$('.rm-lines:not(.rm-ink) :is(.rm-main,.rm-branch)', map).map(read);
    const nodeAt = nodes.map(node => [Number(node.dataset.x), Number(getComputedStyle(node).getPropertyValue('--y'))]);
    map.append(rider);
    // 离指针最近的一点；主线优先一点，免得在岔口来回跳
    function nearest(px, py) {
      let best = null;
      roads.forEach((points, road) => points.slice(1).forEach(([bx, by], i) => {
        const [ax, ay] = points[i], length = (bx - ax) ** 2 + (by - ay) ** 2;
        const k = clamp(((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / length), x = ax + (bx - ax) * k, y = ay + (by - ay) * k;
        const gap = Math.hypot(px - x, (py - y) * .8) + (road === 0 || points.length > 3 ? 0 : 14);
        if (!best || gap < best.gap) best = { x, y, gap };
      }));
      return best;
    }
    let unit = 1, seen = false;
    const field = springs(3, ([x, y, on]) => {
      rider.style.translate = `${(x * unit).toFixed(1)}px ${(y * unit).toFixed(1)}px`;
      rider.style.scale = clamp(on, 0, 1.3).toFixed(3);
    }, { k: 150, c: 19 });
    track(map, {
      move({ x, y, box }) {
        unit = box.width / 3360;
        const spotted = nearest(x * 3360, y * 600);
        field.to[0] = spotted.x; field.to[1] = spotted.y; field.to[2] = 1;
        if (!seen) { seen = true; field.now[0] = spotted.x; field.now[1] = spotted.y; }
        field.go();
        let near = -1, least = 90;
        nodeAt.forEach(([nx, ny], i) => { const gap = Math.hypot(spotted.x - nx, spotted.y - ny); if (gap < least) { least = gap; near = i; } });
        nodes.forEach((node, i) => node.classList.toggle('near', i === near));
      },
      leave() { seen = false; field.to[2] = 0; field.go(); if (!canAnimate()) { field.now[2] = 0; rider.style.scale = 0; } nodes.forEach(node => node.classList.remove('near')); }
    });
  }

  /* 可维护性分数和十轮训练：指到哪根，哪根抬起来，旁边写明是哪一次 */
  const scores = $$('.rs-scores path');
  if (scores.length) {
    const words = scores.map(path => { const title = $('title', path), text = title.textContent; title.remove(); return text; });
    let hot = -1;
    strings($('.rs-scores svg'), scores, (path, v) => { path.style.scale = v ? `1 ${(1 + v * .16).toFixed(3)}` : ''; }, {
      reach: 1.7,
      tell(i) {
        if (i === hot) return;
        if (hot >= 0) scores[hot].classList.remove('hot');
        hot = i;
        if (i < 0) { hush(); return; }
        scores[i].classList.add('hot');
        say(words[i]);
      }
    });
  }
  const lift = amount => (node, v) => { node.style.translate = v ? `0 ${(-v * amount).toFixed(2)}px` : ''; };
  const rounds = $$('.rs-rounds li');
  if (rounds.length) strings($('.rs-rounds'), rounds, lift(16), { reach: 1.1, feel: { k: 260, c: 14 } });
  const dots = $$('.sd-dots i');
  if (dots.length) strings($('.sd-dots'), dots, lift(7), { reach: 1.4, feel: { k: 260, c: 13 } });
  const bass = $$('.sd-bars span');
  if (bass.length) strings($('.sd-bars'), bass, (node, v) => { node.style.scale = v ? `1 ${(1 + v * .22).toFixed(3)}` : ''; }, { reach: 2, feel: { k: 220, c: 11 } });

  /* 泛音：指针像一块补丁，盖到的地方把挖掉的音补齐 */
  const tones = $('.sd-tones');
  if (tones) {
    const ns = 'http://www.w3.org/2000/svg', whole = $('.sd-back', tones).cloneNode(true), clip = document.createElementNS(ns, 'clipPath'), hole = document.createElementNS(ns, 'circle');
    clip.id = 'sd-patch'; clip.append(hole);
    whole.setAttribute('class', 'sd-patch'); whole.setAttribute('clip-path', 'url(#sd-patch)');
    tones.append(clip, whole);
    const field = springs(3, ([x, y, on]) => { hole.setAttribute('cx', x.toFixed(1)); hole.setAttribute('cy', y.toFixed(1)); hole.setAttribute('r', Math.max(0, on * 78).toFixed(1)); }, { k: 170, c: 18 });
    let seen = false;
    track(tones, {
      move({ x, y }) {
        field.to[0] = x * 720; field.to[1] = y * 292; field.to[2] = 1;
        if (!seen) { seen = true; field.now[0] = x * 720; field.now[1] = y * 292; }
        field.go();
      },
      leave() { seen = false; field.to[2] = 0; field.go(); if (!canAnimate()) hole.setAttribute('r', 0); }
    });
  }
  curve();

  /* 联系：邮箱的字母跟着指针起伏 */
  const mail = $('.contact-mail'), address = $('.mail-address');
  if (address) {
    mail.setAttribute('aria-label', mail.textContent.replace(/\s+/g, ' ').trim());
    const [name, host] = address.textContent.split('@');
    const wrap = text => { const part = document.createElement('span'); part.className = 'mail-part'; Array.from(text).forEach(char => { const node = document.createElement('span'); node.textContent = char; part.append(node); }); return part; };
    address.replaceChildren(wrap(name), document.createElement('wbr'), wrap(`@${host}`));
    strings(address, $$('.mail-part>span', address), (node, v) => { node.style.translate = v ? `0 ${(-v * .16).toFixed(3)}em` : ''; node.classList.toggle('hot', v > .5); }, { spots: true, reach: 90, feel: { k: 230, c: 12 } });
  }

  /* 频率响应：竖线停在指针的频率上，读出两条曲线各掉了多少。曲线和页面上画的是同一套算法 */
  function curve() {
    const svg = $('.sd-curve');
    if (!svg) return;
    const ns = 'http://www.w3.org/2000/svg', put = (tag, name) => { const node = document.createElementNS(ns, tag); node.setAttribute('class', name); svg.append(node); return node; };
    const line = put('path', 'sd-cross'), before = put('circle', 'sd-at sd-at-old'), after = put('circle', 'sd-at');
    before.setAttribute('r', 6); after.setAttribute('r', 6);
    const linear = khz => { const a = Math.PI * khz / 44.1; return a ? 40 * Math.log10(Math.sin(a) / a) : 0; };
    const points = [[0, 0], [18, 0], [19, -.004], [19.5, -.008], [19.8, -.08], [20, -.22]];
    const phase = khz => { const i = Math.max(1, points.findIndex(point => point[0] >= khz)), [ax, ay] = points[i - 1], [bx, by] = points[i]; return ay + (by - ay) * (khz - ax) / (bx - ax); };
    const sign = db => (Math.abs(db) < .05 ? '0.0' : db.toFixed(1).replace('-', '−'));
    const read = event => {
      const box = svg.getBoundingClientRect(), khz = clamp((event.clientX - box.left) / box.width * 712 / 32, 0, 20), low = linear(khz), high = phase(khz);
      line.setAttribute('d', `M${(khz * 32).toFixed(1)} 6V236`);
      [[before, low], [after, high]].forEach(([dot, db]) => { dot.setAttribute('cx', (khz * 32).toFixed(1)); dot.setAttribute('cy', (24 - db * 32).toFixed(1)); });
      svg.classList.add('reading');
      say(`${khz.toFixed(1)} kHz　${t('sd.bass.old')} ${sign(low)} dB　${t('sd.bass.new')} ${sign(high)} dB`);
    };
    const stop = () => { svg.classList.remove('reading'); hush(); };
    svg.addEventListener('pointermove', read, { passive: true });
    svg.addEventListener('pointerdown', read, { passive: true });
    ['pointerleave', 'pointercancel'].forEach(name => svg.addEventListener(name, stop));
    window.addEventListener('scroll', () => svg.classList.remove('reading'), { passive: true });
  }
})();
