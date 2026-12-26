/* 藏起来的几处互动：页脚大字、调用栈的 ret、int3 断点和控制台 */
(function () {
  'use strict';
  const { $, $$, t, canAnimate } = window.IntentionApp;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  /* 页脚：指针经过时字母像琴键一样抬起，点一下变成字节，九个都拆开就一起掉下去 */
  const row = $('.fl-row');
  if (row) {
    const mark = row.parentNode, letters = $$('.fl', row), bodies = letters.map(node => $('.fl-body', node));
    const log = document.createElement('p'), done = document.createElement('div');
    log.className = 'fl-log';
    done.className = 'egg-done';
    done.innerHTML = '<p class="hl"></p><button type="button" class="button"></button>';
    $('p', done).textContent = t('eggDone');
    const back = $('button', done);
    back.textContent = t('eggBack');
    mark.append(log, done);
    mark.removeAttribute('aria-hidden');
    row.setAttribute('aria-hidden', 'true');
    done.setAttribute('role', 'status');

    const lift = letters.map(() => ({ y: 0, v: 0, to: 0 }));
    let frame = 0, last = 0, busy = false;
    function spring(now) {
      frame = 0;
      const dt = Math.min(.032, (now - (last || now)) / 1000);
      last = now;
      let moving = false;
      lift.forEach((item, i) => {
        item.v += ((item.to - item.y) * 210 - item.v * 13) * dt;
        item.y += item.v * dt;
        if (Math.abs(item.v) > .05 || Math.abs(item.to - item.y) > .05) moving = true; else { item.y = item.to; item.v = 0; }
        bodies[i].style.transform = item.y ? `translate3d(0,${item.y.toFixed(2)}%,0)` : '';
      });
      if (moving && !busy) frame = requestAnimationFrame(spring); else last = 0;
    }
    const kick = () => { if (!frame && !busy && canAnimate()) frame = requestAnimationFrame(spring); };
    row.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch' || busy) return;
      const box = row.getBoundingClientRect(), x = (event.clientX - box.left) / box.width * letters.length - .5;
      lift.forEach((item, i) => { item.to = -13 * Math.exp(-Math.pow(i - x, 2) / 1.3); });
      kick();
    });
    row.addEventListener('pointerleave', () => { lift.forEach(item => { item.to = 0; }); kick(); });

    const opened = () => letters.filter(node => node.classList.contains('open')).length;
    function report() {
      log.textContent = letters.map(node => node.classList.contains('open') ? node.dataset.char.charCodeAt(0).toString(16).toUpperCase() : '··').join(' ');
      log.classList.toggle('on', opened() > 0);
    }
    async function collapse() {
      busy = true;
      cancelAnimationFrame(frame); frame = 0;
      lift.forEach(item => { item.y = item.v = item.to = 0; });
      await wait(canAnimate() ? 700 : 0);
      if (canAnimate()) {
        // 第一个字母往右一歪，撞到下一个，一路传过去，歪过头的就掉下去
        await Promise.all(bodies.map((body, i) => body.animate([
          { transform: 'none', easing: 'cubic-bezier(.4,0,.9,.6)' },
          { transform: 'rotate(15deg)', offset: .26, easing: 'cubic-bezier(.5,0,.9,.5)' },
          { transform: `translateY(170%) rotate(${28 + i % 3 * 9}deg)` }
        ], { duration: 980, delay: i * 85, fill: 'both' }).finished));
      }
      row.style.visibility = 'hidden';
      done.classList.add('on');
    }
    async function rebuild() {
      if (!done.classList.contains('on')) return;
      done.classList.remove('on');
      row.style.visibility = '';
      letters.forEach(node => node.classList.remove('open'));
      report();
      bodies.forEach(body => { body.getAnimations().forEach(item => { if (item.effect.getKeyframes().length === 3) item.cancel(); }); body.style.transform = ''; });
      if (canAnimate()) {
        await Promise.all(bodies.map((body, i) => body.animate([
          { transform: 'translateY(-210%) rotate(-10deg)', easing: 'cubic-bezier(.5,0,.8,.6)' },
          { transform: 'none', offset: .58, easing: 'cubic-bezier(.2,.6,.4,1)' },
          { transform: 'translateY(-9%)', offset: .76, easing: 'cubic-bezier(.6,0,.8,.4)' },
          { transform: 'none' }
        ], { duration: 900, delay: (letters.length - i) * 55, fill: 'backwards' }).finished));
      }
      busy = false;
    }
    letters.forEach(node => node.addEventListener('click', () => {
      if (busy) return;
      node.classList.toggle('open');
      report();
      if (opened() === letters.length) collapse();
    }));
    back.addEventListener('click', rebuild);
  }

  /* 调用栈：ret 从最深的一帧开始弹，弹空以后重新压回去 */
  const ret = $('.ret'), frames = $$('.layer');
  if (ret && frames.length) {
    let popping = false;
    ret.addEventListener('click', async () => {
      if (popping) return;
      popping = true;
      frames.forEach(node => { node.open = false; });
      const top = $('#tech-stack');
      if (!canAnimate()) { top.scrollIntoView({ block: 'start' }); popping = false; return; }
      const order = frames.slice().reverse();
      const out = order.map((node, i) => node.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(70vw)', opacity: 0 }],
        { duration: 420, delay: i * 75, easing: 'cubic-bezier(.6,0,.9,.4)', fill: 'both' }));
      await wait(260);
      top.scrollIntoView({ behavior: 'smooth', block: 'start' });
      await Promise.all(out.map(item => item.finished));
      const into = frames.map((node, i) => node.animate([{ transform: 'translateX(50vw)', opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 620, delay: 160 + i * 70, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' }));
      out.forEach(item => item.cancel());
      await Promise.all(into.map(item => item.finished));
      into.forEach(item => item.cancel());
      popping = false;
    });
  }

  /* int3：把页面停住，读几个真实的值出来 */
  let panel = null;
  function breakpoint() {
    if (panel) return;
    const root = document.documentElement, resume = canAnimate();
    const hex = (value, width = 8) => `0x${Math.max(0, Math.round(value)).toString(16).toUpperCase().padStart(width, '0')}`;
    const ascii = text => `0x${Array.from(text).slice(0, 8).map(char => char.charCodeAt(0).toString(16).toUpperCase()).join('')}`;
    const here = $$('section[id]').filter(node => node.getBoundingClientRect().top < innerHeight / 2).pop();
    const registers = [
      ['pc', ascii(here ? here.id : 'home'), here ? here.id : 'home'], ['sp', hex(scrollY), 'scrollY'],
      ['x0', hex(innerWidth, 4), 'innerWidth'], ['x1', hex(innerHeight, 4), 'innerHeight'],
      ['x2', ascii(root.dataset.theme), root.dataset.theme], ['x3', ascii(root.lang), root.lang],
      ['x4', hex(document.getElementsByTagName('*').length), 'DOM nodes'], ['x5', hex(performance.now()), 'uptime ms']
    ];
    panel = document.createElement('div');
    panel.className = 'bp';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', t('bpHit'));
    panel.innerHTML = '<div class="bp-head"><p class="hl"></p><button type="button" class="button"></button><small></small></div><dl></dl>';
    $('p', panel).textContent = t('bpHit');
    $('button', panel).textContent = t('bpGo');
    $('small', panel).textContent = t('bpHint');
    registers.forEach(([name, value, note]) => {
      const line = document.createElement('div'), term = document.createElement('dt'), text = document.createElement('dd'), small = document.createElement('span');
      term.textContent = name; text.textContent = `${value} `; small.textContent = note;
      text.append(small); line.append(term, text); $('dl', panel).append(line);
    });
    const running = resume ? document.getAnimations().filter(item => item.playState === 'running' && item.timeline === document.timeline) : [];
    running.forEach(item => item.pause());
    window.IntentionApp.hold(true);
    const go = () => {
      document.removeEventListener('keydown', key);
      running.forEach(item => item.play());
      window.IntentionApp.hold(false);
      panel.remove(); panel = null;
    };
    const key = event => { if (event.key === 'c' || event.key === 'C' || event.key === 'Escape') { event.preventDefault(); go(); } };
    document.addEventListener('keydown', key);
    $('button', panel).addEventListener('click', go);
    document.body.append(panel);
    $('button', panel).focus();
  }
  window.IntentionApp.breakpoint = breakpoint;

  if (window.console && console.log) console.log(`%cINTENTION%c\n${t('eggConsole')}`, 'font:400 40px Smiley,sans-serif;color:#2a2ef0', 'font:14px system-ui');
})();
