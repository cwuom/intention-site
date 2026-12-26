(function () {
  'use strict';
  const root = document.documentElement;
  const core = window.IntentionCore;
  const policy = window.IntentionMotionPolicy;
  const data = window.IntentionData;
  const lang = root.lang.startsWith('en') ? 'en' : 'zh';
  const t = key => core.t(key, lang);
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  const finePointer = matchMedia('(hover:hover) and (pointer:fine)');
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* 隐私模式下只影响记忆偏好 */ } }
  };
  const tier = policy.tier({
    reduced: reduced.matches,
    memory: navigator.deviceMemory || 0,
    cores: navigator.hardwareConcurrency || 0,
    saveData: Boolean(navigator.connection && navigator.connection.saveData)
  });
  root.dataset.motionTier = tier;
  if (!finePointer.matches) root.classList.add('touch');

  const state = { theme: root.dataset.theme, language: lang, motion: store.get('intention-motion') !== 'off' && !reduced.matches };
  // held 是断点停住页面时用的，不改用户保存的动效偏好
  let held = false;
  const canAnimate = () => state.motion && !held && !reduced.matches && !document.hidden;
  const engines = [];
  const refreshEngines = () => engines.forEach(engine => engine.update());

  /* 只在可见且允许动效时运行的部分 */
  function engine(element, { start, stop, still }) {
    const item = { visible: false, running: false };
    item.update = () => {
      const run = item.visible && canAnimate();
      if (run && !item.running) { item.running = true; start(); }
      else if (!run && item.running) { item.running = false; stop(); }
      if (!run && still) still();
    };
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(entries => { item.visible = entries[0].isIntersecting; item.update(); }, { rootMargin: '80px' }).observe(element);
    } else { item.visible = true; }
    engines.push(item);
    item.update();
    return item;
  }

  // 首屏和“近来”共用的日期写法，参数是 2026-12-22 这样的字符串
  const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  function formatDay(date) {
    const [, month, day] = date.split('-').map(Number);
    return lang === 'en' ? `${day} ${MONTHS[month - 1]}` : `${month} 月 ${day} 日`;
  }

  /* 顶栏的底色跟着下面那一段走，手机浏览器的状态栏也一起变 */
  const header = $('.site-header');
  const bar = $('meta[name="theme-color"]');
  function paintBar() {
    const name = { blue: '--blue', over: '--blue', ink: '--block', deep: '--block', paper: '--paper', mist: '--paper-2', light: '--paper-3' }[header.dataset.tone] || '--paper';
    bar.content = getComputedStyle(root).getPropertyValue(name).trim();
  }

  /* 主题与动效偏好 */
  const themeButton = $('.theme-toggle');
  const motionButton = $('.motion-toggle');
  function setTheme(theme) {
    // 切换瞬间关掉所有过渡：否则几十个元素的颜色过渡会同时启动，接下来几百毫秒每帧都要重算样式
    root.classList.add('theme-switching');
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
    state.theme = theme;
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    store.set('intention-theme', theme);
    themeButton.setAttribute('aria-label', theme === 'dark' ? themeButton.dataset.labelLight : themeButton.dataset.labelDark);
    paintBar();
  }
  function toggleTheme(event) {
    const next = state.theme === 'dark' ? 'light' : 'dark';
    const button = event && event.currentTarget && event.currentTarget.getBoundingClientRect ? event.currentTarget : themeButton;
    const method = policy.themeMethod({ motion: state.motion, reduced: reduced.matches, hidden: document.hidden, viewTransition: typeof document.startViewTransition === 'function', touch: root.classList.contains('touch') });
    if (method === 'instant') { setTheme(next); return; }
    if (method === 'ripple') { rippleTheme(next, button); return; }
    if (method === 'wipe') { wipeTheme(next, button); return; }
    const { x, y, radius } = policy.revealCircle(button.getBoundingClientRect(), { width: innerWidth, height: innerHeight });
    const transition = document.startViewTransition(() => setTheme(next));
    transition.ready.then(() => {
      root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 720, easing: 'cubic-bezier(.65,0,.35,1)', pseudoElement: '::view-transition-new(root)' });
    }).catch(() => {});
  }
  // 触屏：主题直接切换（只有一次不可避免的重绘），按钮处放一圈小涟漪，图标旋转换入；
  // 涟漪只是一个小圆环的缩放和透明度，完全由合成器处理
  function rippleTheme(next, button) {
    setTheme(next);
    const rect = button.getBoundingClientRect();
    const ring = document.createElement('span');
    ring.className = 'theme-ripple';
    ring.style.left = `${rect.left + rect.width / 2}px`;
    ring.style.top = `${rect.top + rect.height / 2}px`;
    document.body.append(ring);
    const done = () => { ring.parentNode && ring.parentNode.removeChild(ring); };
    ring.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: .9 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 }],
      { duration: 620, easing: 'cubic-bezier(.22,1,.36,1)' }).finished.then(done, done);
    const icon = $(next === 'dark' ? '.when-dark' : '.when-light', button);
    if (icon && icon.animate) icon.animate([{ transform: 'rotate(-90deg) scale(.4)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 480, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
  // 纯色圆从按钮处铺满屏幕后才切换主题，重绘发生在遮罩之下，随后遮罩淡出
  let wiping = false;
  function wipeTheme(next, button) {
    if (wiping) return;
    wiping = true;
    const { x, y, radius } = policy.revealCircle(button.getBoundingClientRect(), { width: innerWidth, height: innerHeight });
    const cover = document.createElement('div');
    cover.className = 'theme-wipe';
    cover.style.background = next === 'dark' ? '#0f1118' : '#eceef1';
    document.body.append(cover);
    const done = () => { cover.parentNode && cover.parentNode.removeChild(cover); wiping = false; };
    cover.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 480, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' }).finished.then(() => {
      setTheme(next);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        cover.animate({ opacity: [1, 0] }, { duration: 360, easing: 'ease-out', fill: 'forwards' }).finished.then(done, done);
      }));
    }, () => { setTheme(next); done(); });
  }
  function setMotion(enabled) {
    state.motion = enabled && !reduced.matches;
    store.set('intention-motion', enabled ? 'on' : 'off');
    const switched = root.classList.contains('paused') === state.motion;
    const reading = $$('.plate,.rs,.sd,.case,main>section,.sheet>section').filter(node => { const box = node.getBoundingClientRect(); return box.top <= innerHeight * .4 && box.bottom > innerHeight * .4; }).pop();
    const before = reading ? reading.getBoundingClientRect().top : 0;
    root.classList.toggle('paused', !state.motion);
    if (switched && reading && scrollY > innerHeight) window.scrollBy({ top: reading.getBoundingClientRect().top - Math.max(before, Math.min(before, 0) ? header.offsetHeight + 8 : before), behavior: 'instant' });
    motionButton.setAttribute('aria-pressed', String(!state.motion));
    motionButton.setAttribute('aria-label', state.motion ? motionButton.dataset.labelPause : motionButton.dataset.labelResume);
    window.dispatchEvent(new Event('intention:motion'));
    refreshEngines();
  }
  themeButton.addEventListener('click', toggleTheme);
  motionButton.addEventListener('click', () => setMotion(!state.motion));
  setTheme(state.theme);
  setMotion(store.get('intention-motion') !== 'off');
  if (reduced.addEventListener) reduced.addEventListener('change', () => setMotion(store.get('intention-motion') !== 'off'));

  /* 语言切换保留当前位置 */
  $('.language-toggle').addEventListener('click', event => {
    const link = event.currentTarget;
    link.href = link.getAttribute('href').split('#')[0] + (location.hash || '');
  });

  /* 头像：在线头像加载失败时保留本地备用图 */
  const avatar = $('.avatar-live');
  if (avatar) {
    const loaded = () => avatar.classList.add('loaded');
    if (avatar.complete && avatar.naturalWidth) loaded();
    avatar.addEventListener('load', loaded);
    avatar.addEventListener('error', () => avatar.remove());
  }

  /* 首屏：线从左到右长出来，指针下方的圆里能看到字的背面和当天的次数 */
  const hero = $('.hero'), main = $('#main');
  const lens = $('.lens'), inner = $('.lens-inner'), label = $('.lens-label');
  const days = data.days;
  const view = { x: 0, y: 0, tx: 0, ty: 0, r: 120, w: 0, h: 0, art: null, pointer: false, last: 0, frame: 0, visible: true, intro: null, day: '', pin: 0 };
  // 首屏比窗口高时先滚完再固定，之后的内容盖上来
  let pinWidth = 0;
  function pinHero() {
    // 手机上地址栏收起只改高度，这时不重算，免得首屏跳一下
    if (!finePointer.matches && pinWidth === root.clientWidth) return;
    pinWidth = root.clientWidth;
    view.pin = Math.min(0, root.clientHeight - hero.offsetHeight);
    main.style.setProperty('--pin', `${view.pin}px`);
  }
  // 把字标上的线拆成一根根，生长和拨动都按根重画
  const lines = { path: null, full: '', bars: [], span: 1, width: 1, frame: 0, busy: false };
  function readLines() {
    const path = $$('.hero > .hero-art .wm-lines').find(node => node.getBoundingClientRect().width > 0);
    if (path === lines.path) return;
    if (lines.path) lines.path.setAttribute('d', lines.full);
    lines.path = path || null;
    lines.full = path ? path.getAttribute('d') : '';
    lines.bars = Array.from(lines.full.matchAll(/M(-?[\d.]+) (-?[\d.]+)l(-?[\d.]+) -([\d.]+)h([\d.]+)/g), match => match.slice(1).map(Number));
    lines.span = Math.max(...lines.bars.map(item => item[0]), 1);
    lines.width = path ? path.ownerSVGElement.viewBox.baseVal.width : 1;
  }
  // scale 给出某根线此刻的长度倍数，不给就还原成原来的路径
  function paintLines(scale) {
    if (!scale) { lines.path.setAttribute('d', lines.full); return; }
    let d = '';
    for (const [x, y, dx, h, w] of lines.bars) {
      const k = scale(x);
      if (k <= 0) continue;
      const a = (dx * k).toFixed(1), b = (h * k).toFixed(1);
      d += `M${x} ${y}l${a} -${b}h${w}l-${a} ${b}z`;
    }
    lines.path.setAttribute('d', d || 'M0 0');
  }
  function playLines(duration, scale) {
    readLines();
    if (!lines.path || !canAnimate()) return;
    cancelAnimationFrame(lines.frame);
    lines.busy = true;
    let start = 0;
    const draw = now => {
      start = start || now;
      const time = now - start;
      if (time >= duration || !canAnimate()) { lines.busy = false; paintLines(null); return; }
      paintLines(x => scale(x, time));
      lines.frame = requestAnimationFrame(draw);
    };
    draw(performance.now());
  }
  function growLines() {
    hero.classList.add('lines-ready');
    playLines(1650, (x, time) => 1 - Math.pow(1 - Math.max(0, Math.min(1, (time - x / lines.span * 750) / 900)), 4));
  }
  // 点一下首屏，线像琴弦一样从落点向两边荡开
  function pluckLines(clientX) {
    readLines();
    if (!lines.path) return;
    const box = lines.path.ownerSVGElement.getBoundingClientRect();
    const from = (clientX - box.left) / box.width * lines.span;
    playLines(2000, (x, time) => {
      const late = time - Math.abs(x - from) / lines.span * 900;
      return late <= 0 ? 1 : 1 + .75 * Math.sin(late / 62) * Math.exp(-late / 300);
    });
  }

  function measureLens() {
    view.w = hero.clientWidth;
    view.h = hero.clientHeight;
    view.r = lens.offsetWidth / 2 || 120;
    lens.style.setProperty('--hero-w', `${view.w}px`);
    lens.style.setProperty('--hero-h', `${view.h}px`);
    const svg = $$('.hero > .hero-art .wm').find(node => node.getBoundingClientRect().width > 0);
    if (svg) {
      const frame = hero.getBoundingClientRect(), box = svg.getBoundingClientRect(), wide = svg.classList.contains('wm-wide');
      view.art = { left: box.left - frame.left, top: box.top - frame.top, width: box.width, height: box.height, step: wide ? 1 : 2,
        scale: (wide ? days.width : days.pairWidth) / box.width, spans: wide ? days.spans : days.pairSpans };
      view.art.peak = peakSpot(view.art);
    }
    fillDump();
  }
  // 没有指针时停在右半边最高的那根线上，标签正好是最忙的那天
  function peakSpot({ spans, step, scale, left, top, height, width }) {
    const odd = step === 2 ? days.counts.length % 2 : 0;
    let best = { value: -1, x: left + width * .7 };
    spans.forEach(([from, to, first, count]) => {
      for (let i = 0; i < count; i++) {
        const at = odd + (first + i) * step, x = left + (from + (to - from) * (i + .5) / count) / scale;
        const value = days.counts.slice(at, at + step).reduce((sum, item) => sum + item, 0);
        if (x > left + width * .5 && x < left + width * .88 && value > best.value) best = { value, x };
      }
    });
    // 换算成圆心所在高度上的横坐标
    const y = clampY(top + height * .52);
    return { x: best.x + (top + height - y) * .1405, y };
  }
  // 圆心落在哪一天的线上：线和字一样斜着，先按高度把横坐标扳正
  function dayUnder(x, y) {
    const art = view.art;
    if (!art || y < art.top || y > art.top + art.height) return '';
    const u = ((x - art.left) - (art.top + art.height - y) * .1405) * art.scale;
    const span = art.spans.find(item => u <= item[1]) || art.spans[art.spans.length - 1];
    const [from, to, first, count] = span;
    const index = first + Math.max(0, Math.min(count - 1, Math.floor((u - from) / (to - from) * count)));
    const offset = art.step === 2 ? index * 2 + days.counts.length % 2 : index;
    const dates = Array.from({ length: art.step }, (_, i) => new Date(Date.parse(`${days.from}T00:00:00Z`) + (offset + i) * 864e5).toISOString().slice(0, 10));
    const total = days.counts.slice(offset, offset + art.step).reduce((sum, value) => sum + value, 0);
    const text = dates.length > 1 && dates[0].slice(0, 7) === dates[1].slice(0, 7)
      ? lang === 'en' ? `${Number(dates[0].slice(8))}–${formatDay(dates[1])}` : formatDay(dates[0]).replace(' 日', `、${Number(dates[1].slice(8))} 日`)
      : dates.map(formatDay).join(lang === 'en' ? ', ' : '、');
    return t('dayCount').replace('{date}', text).replace('{n}', total.toLocaleString('en-US'));
  }
  // 十六进制底纹按首屏实际宽高生成，只画看得到的字；尺寸不变就不重建
  let dumpSize = '';
  function fillDump() {
    const dump = $('.xray-dump');
    const cols = Math.max(8, Math.ceil(view.w / 20) - 3), rows = Math.ceil(view.h / 17) + 1;
    if (dumpSize === `${cols}x${rows}`) return;
    dumpSize = `${cols}x${rows}`;
    const bytes = new TextEncoder().encode(`${$('.hero-desc').textContent} ${$('.about-lead').textContent} ${data.byteQuote}`);
    const lines = [];
    for (let row = 0; row < rows; row++) {
      const offset = row * cols, cells = [];
      for (let i = 0; i < cols; i++) cells.push(bytes[(offset + i) % bytes.length].toString(16).padStart(2, '0'));
      lines.push(`${offset.toString(16).padStart(6, '0')}  ${cells.join(' ')}`);
    }
    dump.textContent = lines.join('\n');
  }
  // 上不压顶栏，下面给日期留位置
  const clampY = y => Math.max(header.offsetHeight + view.r + 10, Math.min(y, view.h - view.r - 46));
  const drifting = () => canAnimate() && tier === 'full' && !root.classList.contains('touch');
  function restPoint(time = 0) {
    const art = view.art, drift = drifting() ? 1 : 0;
    const spot = art ? art.peak : { x: view.w * .7, y: view.h * .6 };
    return { x: spot.x + Math.sin(time / 2600) * view.w * .05 * drift, y: clampY(spot.y + Math.cos(time / 3400) * 22 * drift) };
  }
  // 圆圈从透镜所在的位置张开，字标也朝这一点推进
  function aimDive() {
    main.style.setProperty('--ox', `${view.x.toFixed(1)}px`);
    main.style.setProperty('--oy', `${(view.y + view.pin).toFixed(1)}px`);
    if (!view.art) return;
    const art = $('.hero > .hero-art');
    art.style.setProperty('--ax', `${view.x.toFixed(1)}px`);
    art.style.setProperty('--ay', `${(view.y - art.offsetTop).toFixed(1)}px`);
  }
  function paintLens() {
    const left = view.x - view.r, top = view.y - view.r;
    lens.style.transform = `translate3d(${left.toFixed(1)}px,${top.toFixed(1)}px,0)`;
    inner.style.transform = `translate3d(${(-left).toFixed(1)}px,${(-top).toFixed(1)}px,0)`;
    const day = dayUnder(view.x, view.y);
    if (day !== view.day) { view.day = day; label.textContent = day; }
  }
  function lensFrame(now) {
    view.frame = 0;
    const dt = Math.min(.05, (now - (view.last || now)) / 1000);
    view.last = now;
    const rest = restPoint(now);
    if (view.intro) {
      const p = Math.max(0, Math.min(1, (now - view.intro.start) / 1900)), e = p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      view.tx = view.x = view.intro.x + (rest.x - view.intro.x) * e;
      view.ty = view.y = rest.y;
      if (p >= 1) view.intro = null;
    } else {
      if (!view.pointer) { view.tx = rest.x; view.ty = rest.y; }
      const k = canAnimate() ? policy.damping(dt, view.pointer ? 14 : 3.2) : 1;
      view.x += (view.tx - view.x) * k;
      view.y += (view.ty - view.y) * k;
    }
    paintLens();
    const settled = Math.abs(view.tx - view.x) < .2 && Math.abs(view.ty - view.y) < .2;
    if (view.visible && (view.intro || !settled || (!view.pointer && drifting()))) view.frame = requestAnimationFrame(lensFrame);
  }
  function kickLens() {
    if (!view.frame && view.visible) { view.last = 0; view.frame = requestAnimationFrame(lensFrame); }
  }
  function moveLensTo(clientX, clientY) {
    const rect = hero.getBoundingClientRect();
    view.pointer = true;
    view.intro = null;
    view.tx = Math.max(0, Math.min(view.w, clientX - rect.left));
    view.ty = clampY(clientY - rect.top);
    kickLens();
  }
  function startLens() {
    measureLens();
    const rest = restPoint(0);
    view.x = view.tx = rest.x;
    view.y = view.ty = rest.y;
    if (canAnimate()) {
      view.intro = { start: performance.now() + 700, x: -view.r * 1.3 };
      view.x = view.intro.x;
    }
    hero.classList.add('lens-on');
    paintLens();
    kickLens();
    aimDive();
    hero.addEventListener('click', event => { if (!event.target.closest('a,button')) pluckLines(event.clientX); });
    hero.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      // 指到按钮和链接时让开，不挡住要点的东西
      lens.classList.toggle('aside', Boolean(event.target.closest('a,button')));
      moveLensTo(event.clientX, event.clientY);
    }, { passive: true });
    // 触屏抬手后也会触发 pointerleave，只有鼠标离开才让透镜回到默认位置
    hero.addEventListener('pointerleave', event => { if (event.pointerType !== 'mouse') return; lens.classList.remove('aside'); view.pointer = false; kickLens(); });
    // 触屏上必须长按透镜才能拖动；手指一开始就移动视为滚动页面，不抢手势
    const hold = { timer: 0, dragging: false, startX: 0, startY: 0, dx: 0, dy: 0 };
    const cancelHold = () => { clearTimeout(hold.timer); hold.timer = 0; };
    function endHold() {
      cancelHold();
      if (!hold.dragging) return;
      hold.dragging = false;
      lens.classList.remove('dragging');
    }
    lens.addEventListener('touchstart', event => {
      if (event.touches.length !== 1) { endHold(); return; }
      const touch = event.touches[0], rect = hero.getBoundingClientRect();
      hold.startX = touch.clientX; hold.startY = touch.clientY;
      // 记住手指与透镜中心的偏移，拖动时透镜不会跳到手指下
      hold.dx = view.x - (touch.clientX - rect.left);
      hold.dy = view.y - (touch.clientY - rect.top);
      cancelHold();
      hold.timer = setTimeout(() => {
        hold.timer = 0;
        hold.dragging = true;
        view.intro = null;
        view.pointer = true;
        lens.classList.add('dragging');
        if (navigator.vibrate) navigator.vibrate(12);
      }, 380);
    }, { passive: true });
    lens.addEventListener('touchmove', event => {
      const touch = event.touches[0] || event.changedTouches[0];
      if (hold.dragging) {
        event.preventDefault();
        moveLensTo(touch.clientX + hold.dx, touch.clientY + hold.dy);
      } else if (Math.hypot(touch.clientX - hold.startX, touch.clientY - hold.startY) > 8) cancelHold();
    }, { passive: false });
    lens.addEventListener('touchend', endHold);
    lens.addEventListener('touchcancel', endHold);
    lens.addEventListener('contextmenu', event => event.preventDefault());
    engines.push({ update: kickLens });
  }
  pinHero();
  // 字体到位后文案高度才定下来，再长线和放透镜
  const fontsReady = document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 1200))]) : Promise.resolve();
  fontsReady.then(() => { pinWidth = 0; pinHero(); growLines(); startLens(); });
  // 开始往下滚就把透镜停住，圆圈从它停的地方张开；完全盖住后首屏不再接收点击
  let diving = false;
  function watchHero() {
    const travelled = scrollY + view.pin, moving = travelled > 4;
    if (moving !== diving) {
      diving = moving;
      view.visible = !moving;
      if (moving) { view.intro = null; cancelAnimationFrame(view.frame); view.frame = 0; aimDive(); } else kickLens();
    }
    hero.classList.toggle('covered', travelled > innerHeight * .6);
  }
  window.addEventListener('scroll', watchHero, { passive: true });
  watchHero();
  hero.addEventListener('focusin', () => { if (scrollY + view.pin > innerHeight * .3) window.scrollTo({ top: 0, behavior: 'auto' }); });
  // 首屏是固定的，浏览器认为它一直在视口里，回到顶部要自己滚
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href="#home"]');
    if (!link) return;
    event.preventDefault();
    history.replaceState(null, '', location.pathname + location.search);
    window.scrollTo({ top: 0, behavior: canAnimate() ? 'smooth' : 'auto' });
  });

  /* 顶栏颜色和当前栏目 */
  const navLinks = $$('.site-nav a');
  const toned = $$('[data-tone]:not(.site-header)');
  let toneObserver = null;
  function watchTones() {
    if (toneObserver) toneObserver.disconnect();
    const under = new Set(), line = Math.round(header.offsetHeight / 2);
    toneObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => under[entry.isIntersecting ? 'add' : 'delete'](entry.target));
      // 首屏一直垫在底下，后出现的优先
      const top = toned.filter(node => under.has(node)).pop();
      const tone = top ? top.dataset.tone : 'paper';
      if (tone !== header.dataset.tone) { header.dataset.tone = tone; paintBar(); }
    }, { rootMargin: `-${line}px 0px -${Math.max(0, innerHeight - line - 1)}px 0px` });
    toned.forEach(node => toneObserver.observe(node));
  }
  if ('IntersectionObserver' in window) {
    watchTones();
    const sectionObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        // 逆向那一段盖在首屏上，用场景里的标记判断；往回滚到首屏时清掉高亮
        const dive = entry.target.classList.contains('dive-tone'), back = dive && !entry.isIntersecting && entry.boundingClientRect.top > 0;
        if (!entry.isIntersecting && !back) return;
        const id = back ? '' : dive || entry.target.classList.contains('research-body') ? 'research' : entry.target.id === 'tech-stack' ? 'about' : entry.target.id;
        navLinks.forEach(link => link.setAttribute('aria-current', String(link.hash === `#${id}`)));
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('.dive-tone, .research-body, .sheet > section').forEach(section => sectionObserver.observe(section));
  }

  /* 每个滚动动画都占一个合成层，离屏幕还远的先不挂；元素播完以后就是原样，撤掉也看不出来 */
  const farObserver = new IntersectionObserver(entries => entries.forEach(entry => entry.target.classList.toggle('far', !entry.isIntersecting)), { rootMargin: '45% 0px' });
  $$('.dive-stage,.case,.byte-lab,.research-areas,.sheet .section-head,.lead,.post-list,.worklog,.plate,.rs,.sd,.about-copy,.contact-mail,.contact-row,.channels,.brief,.footer-mark').forEach(node => farObserver.observe(node));

  /* 大标题拆成单字，一个接一个立起来；英文按字母拆，折行只在单词之间 */
  $$('.sheet .section h2').forEach(title => {
    const words = title.textContent.trim();
    title.setAttribute('aria-label', words);
    title.classList.add('split');
    // 每个字的先后按它在标题里的位置算，字多的标题也在同样的路程里立完
    const total = Math.max(4, words.replace(/ /g, '').length);
    let i = 0;
    title.innerHTML = words.split(' ').map(word => `<span class="word" aria-hidden="true">${Array.from(word).map(char => `<span class="ch" style="--at:${(i++ / total).toFixed(3)}">${esc(char)}</span>`).join('')}</span>`).join('');
  });

  /* 每个作品先是一整屏的名字，滚动时缩回标题的位置。大字按最大的尺寸排好再缩小，边缘一直清楚；
     这里只量出两头的位置和比例，动画本身在 stage.css 里跟着滚动走 */
  const openings = $$('.plate[data-run]').map(plate => {
    const card = $('.plate-card', plate), title = $('h3', card), big = document.createElement('p');
    big.className = 'plate-big'; big.setAttribute('aria-hidden', 'true');
    card.append(big);
    return { plate, card, title, big };
  });
  function linesOf(node, size) {
    // 标题在窄栏里会折行，大字照着同样的位置折；每个字占多宽也照抄，字距才对得上
    const text = node.firstChild, range = document.createRange(), lines = [];
    let top = null, before = null;
    Array.from(text.data).forEach((char, i) => {
      range.setStart(text, i); range.setEnd(text, i + 1);
      const box = range.getClientRects()[0];
      if (!box || !box.width) return;
      if (top === null || Math.abs(box.top - top) > box.height * .5) { lines.push([]); top = box.top; before = null; }
      if (before) before.wide = (box.left - before.left) / size;
      before = { char, left: box.left, wide: 0 };
      lines[lines.length - 1].push(before);
    });
    return lines;
  }
  function measureOpenings() {
    const wide = root.clientWidth, high = innerHeight, bar = header.offsetHeight, edge = Math.max(24, wide * .04);
    openings.map(({ plate, card, title }) => {
      if (plate.hidden || !title.offsetWidth) return null;
      let x = 0, y = 0;
      for (let node = title; node && node !== card; node = node.offsetParent) { x += node.offsetLeft; y += node.offsetTop; }
      const link = $('a', title), range = document.createRange();
      range.selectNodeContents(link);
      const zoom = title.getBoundingClientRect().width / title.offsetWidth || 1, width = range.getBoundingClientRect().width / zoom;
      const size = parseFloat(getComputedStyle(title).fontSize), scale = Math.min((wide - edge * 2) / width, high * .64 / title.offsetHeight);
      return { x, y, width, tall: title.offsetHeight, size, scale, lines: linesOf(link, size * zoom) };
    }).forEach((at, i) => {
      const { plate, big } = openings[i];
      if (!at) return;
      big.innerHTML = at.lines.map(line => `<span class="pb-line">${line.map(({ char, wide }) => `<i${wide ? ` style="width:${wide.toFixed(4)}em"` : ''}>${char === ' ' ? '&nbsp;' : esc(char)}</i>`).join('')}</span>`).join('');
      const set = (name, value) => big.style.setProperty(name, value);
      big.style.fontSize = `${(at.size * at.scale).toFixed(2)}px`;
      set('--x0', `${((wide - at.width * at.scale) / 2).toFixed(1)}px`);
      set('--y0', `${(bar + (high - bar - at.tall * at.scale) / 2).toFixed(1)}px`);
      set('--x1', `${at.x}px`);
      set('--y1', `${at.y}px`);
      set('--k', (1 / at.scale).toFixed(5));
      plate.classList.add('titled');
    });
  }
  measureOpenings();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureOpenings);
  window.addEventListener('load', measureOpenings);
  window.addEventListener('intention:motion', measureOpenings);

  /* 路线图：按实际宽度算出笔尖经过每个节点时滚到了哪里 */
  const map = $('.rm-map'), scroller = $('.rm-scroller');
  function measureRoute() {
    const width = map.offsetWidth, pen = root.clientWidth * .62, unit = width / 3360;
    $$('.rm-node', map).forEach(node => {
      const progress = Math.max(0, Math.min(1, (Number(node.dataset.x) * unit - pen) / (width - pen)));
      node.style.setProperty('--p', `${(progress * 100).toFixed(1)}%`);
    });
    // 固定平移时里面没有可滚动的内容，不需要停留焦点
    const scrollable = scroller.scrollWidth > scroller.clientWidth + 4 && getComputedStyle(scroller).overflowX !== 'visible';
    if (scrollable) scroller.setAttribute('tabindex', '0'); else scroller.removeAttribute('tabindex');
  }
  measureRoute();
  window.addEventListener('intention:motion', measureRoute);
  let resizing = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(() => { pinHero(); measureLens(); kickLens(); aimDive(); measureRoute(); measureOpenings(); if (toneObserver) watchTones(); });
  }, { passive: true });

  /* 跟着滚轮走的演示：把滚动位置换算成 0 到 1 的进度交给 seek 去画。
     卡片停在屏幕里时按轨道走了多少算，不停屏时按演示经过屏幕的位置算 */
  const scrubs = [];
  let scrubFrame = 0, scrubLast = 0, scrolledAt = 0;
  function measureScrub(item) {
    const { element, track, card } = item;
    item.pinned = false;
    if (track && track.hasAttribute('data-run')) {
      const box = track.getBoundingClientRect(), room = box.height - card.offsetHeight - item.lead;
      if (room > 120 && getComputedStyle(card).position === 'sticky') {
        item.pinned = true;
        // 大字先走完 lead 那一段；头尾各留一点，停稳了再开始，演完了再放行
        return Math.max(0, Math.min(1, ((item.top - box.top - item.lead) / room - .03) / .87));
      }
    }
    const box = element.getBoundingClientRect(), height = innerHeight;
    return Math.max(0, Math.min(1, (height * .88 - box.top) / (height * .46 + box.height / 2)));
  }
  function runScrubs(now) {
    const dt = scrubLast ? (now - scrubLast) / 1000 : 1 / 60, follow = policy.damping(dt, 12);
    scrubLast = now; scrubFrame = 0;
    const live = scrubs.filter(item => item.live);
    // 先一起读位置，再一起画，避免反复触发排版
    live.forEach(item => { const measured = measureScrub(item); item.goal = item.peek === null ? measured : item.peek; });
    let moving = false;
    live.forEach(item => {
      const show = item.show;
      if (show) {
        if (Math.abs(item.goal - show.goal) > .02) item.show = null;
        else {
          const p = Math.min(1, (now - show.begin) / show.ms);
          item.value = show.from + (show.to - show.from) * p;
          item.seek(item.value, item.pinned);
          if (p < 1) moving = true; else { item.show = null; item.idle = item.goal; }
          return;
        }
      }
      // 点按钮播完以后停在结果上，直到再次滚动
      if (item.idle !== null) { if (Math.abs(item.goal - item.idle) < .004) return; item.idle = null; }
      const gap = item.goal - item.value;
      if (!gap && !item.fresh) return;
      item.value = item.fresh || Math.abs(gap) < .0006 ? item.goal : item.value + gap * follow;
      item.fresh = false;
      item.seek(item.value, item.pinned);
      if (item.value !== item.goal) moving = true;
    });
    if (moving) scrubFrame = requestAnimationFrame(runScrubs); else scrubLast = 0;
  }
  const wakeScrubs = () => { if (!scrubFrame) scrubFrame = requestAnimationFrame(runScrubs); };
  // 停屏的位置，以及开场大字占掉的那段路程
  const settleScrub = item => {
    if (!item.card) return;
    item.top = parseFloat(getComputedStyle(item.card).top) || 0;
    item.lead = item.track ? (parseFloat(getComputedStyle(item.track).getPropertyValue('--lead')) || 0) * innerHeight / 100 : 0;
  };
  function scrub(element, seek, { rest = 1, onRest } = {}) {
    const card = element.closest('.plate-card');
    const item = { element, seek, card, track: element.closest('.plate'), top: 0, lead: 0, live: false, fresh: true, value: 0, goal: 0, show: null, idle: null, peek: null, pinned: false };
    const settle = () => { if (onRest) onRest(); else seek(rest, false); };
    scrubs.push(item);
    engine(element, {
      start: () => { item.live = true; item.fresh = true; item.idle = null; settleScrub(item); wakeScrubs(); },
      stop: () => { item.live = false; item.show = null; item.peek = null; },
      // 离开屏幕时保持原样，只有动效关掉才停到静止画面
      still: () => { if (!canAnimate() && !document.hidden) settle(); }
    });
    return {
      get pinned() { return item.pinned; },
      // 指针在演示上移动时由它决定进度；一滚动就交还给滚轮，免得滚的时候画面不动
      peek(value) {
        if (!item.live || performance.now() - scrolledAt < 350) return;
        item.peek = value; item.show = null; item.idle = null;
        wakeScrubs();
      },
      release() { if (item.peek === null) return; item.peek = null; wakeScrubs(); },
      play(ms, from = 0, to = 1) {
        if (!item.live) { settle(); return; }
        if (item.peek !== null) { item.peek = null; item.goal = measureScrub(item); }
        item.show = { begin: performance.now(), ms, from, to, goal: item.goal }; item.idle = null;
        wakeScrubs();
      },
      halt() { item.show = null; item.idle = item.goal; },
      // 滚到停屏过程中的某个进度
      go(value) {
        const box = item.track.getBoundingClientRect();
        window.scrollTo({ top: scrollY + box.top - item.top + item.lead + (box.height - card.offsetHeight - item.lead) * (.03 + value * .87), behavior: canAnimate() ? 'smooth' : 'auto' });
      }
    };
  }
  window.addEventListener('scroll', () => { scrolledAt = performance.now(); scrubs.forEach(item => { item.peek = null; }); wakeScrubs(); }, { passive: true });
  window.addEventListener('resize', () => { scrubs.forEach(item => { item.fresh = true; settleScrub(item); }); wakeScrubs(); }, { passive: true });

  const hold = value => { held = value; refreshEngines(); };
  window.IntentionApp = { hold, state, setTheme, setMotion, toggleTheme, $, $$, t, store, policy, canAnimate, engine, scrub, formatDay, hero: { lines, read: readLines, paint: paintLines } };

  /* 作品分类 */
  const filterButtons = $$('.filters button');
  const projectNodes = $$('[data-project][data-categories]');
  const count = $('#project-count');
  const plates = $('.plates');
  function applyFilter(key) {
    let shown = 0;
    projectNodes.forEach(node => {
      const match = key === 'all' || node.dataset.categories.split(' ').includes(key);
      node.hidden = !match;
      if (match) shown += 1;
    });
    filterButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === key)));
    plates.dataset.filter = key;
    measureOpenings();
    count.textContent = `${t('showing')} ${shown} / ${projectNodes.length}`;
  }
  filterButtons.forEach(button => button.addEventListener('click', () => {
    applyFilter(button.dataset.filter);
    if (canAnimate() && plates.animate) plates.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
  }));

  /* 对话框：统一的打开与带动画的关闭 */
  function openDialog(dialog) {
    if (dialog.open) return;
    dialog.classList.remove('closing');
    dialog.showModal();
    document.body.style.overflow = 'hidden';
  }
  function closeDialog(dialog) {
    if (!dialog.open || dialog.classList.contains('closing')) return;
    const finish = () => { dialog.classList.remove('closing'); dialog.close(); };
    if (!canAnimate()) { finish(); return; }
    dialog.classList.add('closing');
    setTimeout(finish, 260);
  }
  $$('dialog').forEach(dialog => {
    dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(dialog); });
    dialog.addEventListener('click', event => { if (event.target === dialog) closeDialog(dialog); });
    dialog.addEventListener('close', () => { if (!$$('dialog').some(d => d.open)) document.body.style.overflow = ''; });
  });

  /* 项目详情 */
  const projectDialog = $('#project-dialog');
  const projectContent = $('#project-dialog-content');
  const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
  function fillProject(id) {
    const project = core.getProject(id, lang);
    if (!project) return false;
    const features = Array.isArray(project.features) ? project.features : [];
    const topics = project.topics || project.tags;
    const sources = project.sources || [];
    projectContent.innerHTML = `
<p class="detail-status">${esc(project.status)}</p>
<h2 id="detail-title">${esc(project.name)}</h2>
<p class="detail-tagline">${esc(project.tagline)}</p>
<p class="detail-description">${esc(project.description)}</p>
<dl class="detail-features">${features.map(([title, body]) => `<div><dt>${esc(title)}</dt><dd>${esc(body)}</dd></div>`).join('')}</dl>
<p class="detail-note">${esc(project.note)}</p>
<h3 class="detail-section">${esc(t('topicsLabel'))}</h3>
<ul class="tag-list">${topics.map(topic => `<li>${esc(topic)}</li>`).join('')}</ul>
${sources.length ? `<h3 class="detail-section">${esc(t('sourceReading'))}</h3><div class="detail-sources">${sources.map(([label, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}${icon('up')}</a>`).join('')}</div>` : ''}
<div class="detail-actions"><a class="button button-solid" href="${esc(project.url)}" target="_blank" rel="noopener noreferrer">${esc(t('detailLink'))}${icon('up')}</a>${project.site ? `<a class="button" href="${esc(project.site)}" target="_blank" rel="noopener noreferrer">${esc(t('officialSite'))}${icon('up')}</a>` : ''}${id === 'desktop' ? `<button class="button detail-gallery" type="button">${esc(t('galleryOpen'))}${icon('image')}</button>` : ''}</div>`;
    projectDialog.scrollTop = 0;
    return true;
  }
  // 从作品那一屏打开时，标题自己走到详情页里去
  function showProject(id, from) {
    const title = from && from.closest('.plate-card') && $('h3', from.closest('.plate-card'));
    if (!title || !canAnimate() || typeof document.startViewTransition !== 'function') { if (fillProject(id)) openDialog(projectDialog); return; }
    title.style.viewTransitionName = 'project-name';
    root.classList.add('morphing');
    const clear = () => { title.style.viewTransitionName = ''; const head = $('#detail-title'); if (head) head.style.viewTransitionName = ''; root.classList.remove('morphing'); };
    const moving = document.startViewTransition(() => {
      title.style.viewTransitionName = '';
      if (!fillProject(id)) return;
      openDialog(projectDialog);
      $('#detail-title').style.viewTransitionName = 'project-name';
    });
    moving.finished.then(clear, clear);
    moving.ready.catch(() => {});
  }
  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-detail]');
    if (trigger) { event.preventDefault(); showProject(trigger.dataset.detail, trigger); }
  });
  $('.dialog-close').addEventListener('click', () => closeDialog(projectDialog));

  /* 桌面端截图 */
  const galleryDialog = $('#gallery-dialog');
  const galleryFrame = $('.gallery-frame', galleryDialog), galleryTabs = $$('.gallery-tabs button', galleryDialog);
  const showShot = index => galleryFrame.scrollTo({ left: index * galleryFrame.clientWidth, behavior: canAnimate() ? 'smooth' : 'auto' });
  galleryTabs.forEach((tab, index) => tab.addEventListener('click', () => showShot(index)));
  galleryFrame.addEventListener('scroll', () => {
    const at = Math.round(galleryFrame.scrollLeft / Math.max(1, galleryFrame.clientWidth));
    galleryTabs.forEach((tab, index) => tab.setAttribute('aria-pressed', String(index === at)));
  }, { passive: true });
  const openGallery = () => openDialog(galleryDialog);
  document.addEventListener('click', event => {
    if (event.target.closest('.index-gallery, .detail-gallery')) { if (projectDialog.open) projectDialog.close(); openGallery(); }
  });
  $('.gallery-close').addEventListener('click', () => closeDialog(galleryDialog));

  /* 快捷导航 */
  const commandDialog = $('#command-dialog');
  const commandInput = $('#command-input');
  const commandResults = $('#command-results');
  let commands = [], selected = 0;
  const external = { github: 'https://github.com/cwuom', telegram: 'https://t.me/ouom_bot', 'blog-site': 'https://blog.kano.kim/' };
  function renderCommands() {
    commands = core.searchCommands(commandInput.value, lang);
    selected = Math.min(selected, Math.max(0, commands.length - 1));
    commandResults.innerHTML = commands.length
      ? commands.map((item, index) => `<button type="button" class="command-item" role="option" id="cmd-${index}" data-index="${index}" aria-selected="${index === selected}"><span>${esc(item.label)}</span><span>${esc(item.hint)}</span></button>`).join('')
      : `<p class="command-empty">${esc(t('cmdEmpty'))}</p>`;
    commandInput.setAttribute('aria-activedescendant', commands.length ? `cmd-${selected}` : '');
    const active = $(`#cmd-${selected}`);
    if (active) active.scrollIntoView({ block: 'nearest' });
  }
  function scrollToSection(id) {
    const target = document.getElementById(id);
    if (target) target.scrollIntoView({ behavior: canAnimate() ? 'smooth' : 'auto', block: 'start' });
  }
  function runCommand(item) {
    if (!item) return;
    commandDialog.close();
    const id = item.id;
    if (id.startsWith('project:')) { showProject(id.slice(8)); return; }
    if (external[id]) { window.open(external[id], '_blank', 'noopener'); return; }
    if (id === 'theme') { toggleTheme(); return; }
    if (id === 'motion') { setMotion(!state.motion); return; }
    if (id === 'language') { location.href = $('.language-toggle').getAttribute('href') + (location.hash || ''); return; }
    if (id === 'lab') { scrollToSection('byte-lab'); return; }
    if (id === 'int3') { window.IntentionApp.breakpoint(); return; }
    scrollToSection(id);
  }
  function openCommands() {
    commandInput.value = '';
    selected = 0;
    renderCommands();
    openDialog(commandDialog);
    commandInput.focus();
  }
  $('.command-trigger').addEventListener('click', openCommands);
  $('.command-close').addEventListener('click', () => closeDialog(commandDialog));
  commandInput.addEventListener('input', () => { selected = 0; renderCommands(); });
  commandInput.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (commands.length) { selected = (selected + (event.key === 'ArrowDown' ? 1 : -1) + commands.length) % commands.length; renderCommands(); }
    } else if (event.key === 'Enter') { event.preventDefault(); runCommand(commands[selected]); }
  });
  commandResults.addEventListener('click', event => {
    const item = event.target.closest('.command-item');
    if (item) runCommand(commands[Number(item.dataset.index)]);
  });
  document.addEventListener('keydown', event => {
    const typing = event.target.closest && event.target.closest('input, textarea, [contenteditable="true"]');
    if ((event.key === 'k' || event.key === 'K') && (event.metaKey || event.ctrlKey)) { event.preventDefault(); commandDialog.open ? closeDialog(commandDialog) : openCommands(); }
    else if (event.key === '/' && !typing && !$$('dialog').some(d => d.open)) { event.preventDefault(); openCommands(); }
  });

  /* 字节观察器 */
  const byteGrid = $('#byte-grid');
  if (byteGrid) {
    const bytes = Array.from(new TextEncoder().encode(data.byteQuote)).slice(0, 28);
    const scan = $('#byte-scan');
    let current = 0, scanTimer = 0;
    const char = value => value === 32 ? '␠' : String.fromCharCode(value);
    function inspect(index, focus = false) {
      current = index;
      const value = bytes[index];
      $$('button', byteGrid).forEach((button, i) => { button.setAttribute('aria-pressed', String(i === index)); button.tabIndex = i === index ? 0 : -1; });
      $('#byte-offset').textContent = `0x${index.toString(16).padStart(2, '0').toUpperCase()}`;
      $('#byte-hex').textContent = value.toString(16).padStart(2, '0').toUpperCase();
      $('#byte-bin').textContent = value.toString(2).padStart(8, '0');
      $('#byte-char').textContent = char(value);
      if (focus) byteGrid.children[index].focus();
    }
    function stopScan() { clearInterval(scanTimer); scanTimer = 0; scan.disabled = false; }
    $$('button', byteGrid).forEach((button, index) => {
      // 页面在静止的鼠标下面滚过时也会触发移入，只认真正的移动，免得顶掉键盘选中的字节
      button.addEventListener('pointermove', event => { if (!scanTimer && index !== current && event.pointerType === 'mouse' && (event.movementX || event.movementY)) inspect(index); });
      button.addEventListener('focus', () => { if (!scanTimer) inspect(index); });
      button.addEventListener('click', () => { stopScan(); inspect(index); });
    });
    byteGrid.addEventListener('keydown', event => {
      const row = getComputedStyle(byteGrid).gridTemplateColumns.split(' ').length;
      const moves = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: row, ArrowUp: -row, Home: -current, End: bytes.length - 1 - current };
      if (!(event.key in moves)) return;
      event.preventDefault();
      stopScan();
      inspect(Math.max(0, Math.min(bytes.length - 1, current + moves[event.key])), true);
    });
    scan.addEventListener('click', () => {
      stopScan();
      scan.disabled = true;
      let index = 0;
      inspect(0);
      scanTimer = setInterval(() => {
        index += 1;
        if (index >= bytes.length) { stopScan(); inspect(0); return; }
        inspect(index);
      }, canAnimate() ? 110 : 30);
    });
    inspect(0);
  }

  /* 复制 GitHub 地址 */
  const copyButton = $('#copy-profile');
  if (copyButton) {
    const copyLabel = $('#copy-label');
    copyButton.addEventListener('click', async () => {
      const text = 'https://github.com/cwuom';
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch {
        const area = document.createElement('textarea');
        area.value = text; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
        document.body.append(area); area.select();
        try { ok = document.execCommand('copy'); } catch { ok = false; }
        area.remove();
      }
      copyLabel.textContent = ok ? t('copied') : t('copyFail');
      copyButton.classList.toggle('done', ok);
      setTimeout(() => { copyLabel.textContent = t('copy'); copyButton.classList.remove('done'); }, 2200);
    });
  }

  document.addEventListener('visibilitychange', refreshEngines);
})();
