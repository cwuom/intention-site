/* 打开页面时补上构建之后的变化：Star、关注人数、代码动态和新文章
   直接请求 GitHub 的公开接口和博客的订阅源；任何一个失败，页面就保持构建时的内容 */
(function () {
  'use strict';
  const { $, $$, t, store, formatDay } = window.IntentionApp;
  const live = window.IntentionLive, base = window.IntentionData.live;
  const FRESH = 30 * 60e3, KEY = 'intention-live';
  const number = value => value.toLocaleString('en-US');
  const github = async path => {
    const response = await fetch(`https://api.github.com/${path}`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  };

  // 边下边读，读到已知的文章就断开，通常只下载几十 KB
  async function newPosts() {
    const abort = new AbortController();
    const response = await fetch(base.feed, { signal: abort.signal, credentials: 'omit' });
    if (!response.ok || !response.body) throw new Error('feed');
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let text = '', result = { posts: [], done: false };
    while (!result.done) {
      const { value, done } = await reader.read();
      text += decoder.decode(value || new Uint8Array(), { stream: !done });
      result = live.readFeed(text, { home: base.home, known: base.posts });
      if (done) break;
    }
    abort.abort();
    return result.posts.slice(0, 3);
  }

  async function collect() {
    const [profile, repos, events, posts] = await Promise.allSettled([
      github(`users/${base.user}`), github(`users/${base.user}/repos?per_page=100&type=owner&sort=pushed`),
      github(`users/${base.user}/events/public?per_page=60`), newPosts()
    ]);
    const good = item => item.status === 'fulfilled' ? item.value : null;
    const list = good(repos) ? live.readRepos(good(repos), base) : null;
    const fresh = [...(list ? list.log : []), ...(good(events) ? live.readReleases(good(events), base) : [])];
    if (!good(profile) && !list && !good(posts)) throw new Error('offline');
    return { at: Date.now(), base: base.syncedAt, followers: good(profile) ? good(profile).followers : null, stars: list && list.full ? list.stars : null,
      each: list ? list.each : {}, log: live.mergeLog(base.log, fresh, base.syncedAt), posts: good(posts) || [], github: Boolean(list),
      complete: Boolean(good(profile) && list && good(events) && good(posts)) };
  }

  const text = (tag, value, attributes = {}) => {
    const node = document.createElement(tag);
    node.textContent = value;
    Object.entries(attributes).forEach(([name, content]) => node.setAttribute(name, content));
    return node;
  };
  const link = (url, attributes = {}) => {
    const node = document.createElement('a');
    Object.entries({ href: url, target: '_blank', rel: 'noopener noreferrer', ...attributes }).forEach(([name, value]) => node.setAttribute(name, value));
    return node;
  };
  function replaceNumber(node, value) {
    const strong = $('strong', node);
    if (strong && Number.isInteger(value)) strong.textContent = number(value);
  }
  function describe(item) {
    if (item.type === 'release') return t('logRelease').replace('{tag}', item.tag);
    return item.type === 'repo' ? t('logRepo') : t('logPush');
  }

  function apply(result) {
    $$('[data-live="stars"]').forEach(node => replaceNumber(node, result.stars));
    $$('[data-live="followers"]').forEach(node => replaceNumber(node, result.followers));
    $$('[data-live="repo-stars"]').forEach(node => {
      const value = result.each[node.dataset.repo];
      if (Number.isInteger(value)) node.textContent = (value === 1 ? t('factStar') : t('factStars')).replace('{n}', number(value));
    });
    const list = $('.worklog-list');
    if (list && result.github && JSON.stringify(result.log) !== JSON.stringify(base.log)) {
      list.replaceChildren(...result.log.filter(item => live.safe(item.url)).map(item => {
        const row = document.createElement('li'), anchor = link(item.url);
        anchor.append(text('time', formatDay(live.day(item.at)), { datetime: item.at }), text('strong', item.repo), text('span', describe(item)));
        row.append(anchor);
        return row;
      }));
    }
    const posts = $('.post-list');
    result.posts.filter(post => live.safe(post.url) && !$$('[data-post]').some(node => node.dataset.post === post.url)).reverse().forEach(post => {
      // 新标题里的字不一定在裁剪过的标题字体里，整条改用系统字体
      const row = text('li', '', { class: 'post just-in system-type', 'data-post': post.url });
      const meta = text('p', '', { class: 'post-meta', 'data-new': t('postNew') }), heading = document.createElement('h3'), anchor = link(post.url, { lang: 'zh-CN' });
      meta.append(text('time', formatDay(post.date), { datetime: post.date }));
      anchor.textContent = post.title;
      heading.append(anchor);
      row.append(meta, heading);
      if (post.subtitle) row.append(text('p', post.subtitle, { class: 'post-sub', lang: 'zh-CN' }));
      posts.prepend(row);
      if (posts.children.length > 4) posts.lastElementChild.remove();
    });
    const stamp = $('[data-live="updated"] time');
    // 只更新成功一部分时，保留原来的时间
    if (stamp && result.complete) {
      const moment = new Date(result.at + 8 * 3600e3), clock = moment.toISOString().slice(11, 16);
      stamp.textContent = t('updatedAt').replace('{time}', `${formatDay(moment.toISOString().slice(0, 10))} ${clock}`);
      stamp.setAttribute('datetime', new Date(result.at).toISOString());
    }
  }

  let last = Date.parse(base.syncedAt), busy = false;
  async function refresh() {
    if (busy || Date.now() - last < FRESH) return;
    let cached = null;
    try { cached = JSON.parse(store.get(KEY)); } catch { /* 缓存损坏就当没有 */ }
    if (cached && cached.base === base.syncedAt && Date.now() - cached.at < FRESH) { last = cached.at; apply(cached); return; }
    busy = true;
    try {
      const result = await collect();
      store.set(KEY, JSON.stringify(result));
      apply(result);
    } catch { /* 离线或接口限流时保持原样 */ }
    // 失败也记一次时间，避免反复请求
    last = Date.now();
    busy = false;
  }
  const idle = window.requestIdleCallback || (task => setTimeout(task, 1200));
  idle(refresh, { timeout: 4000 });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
