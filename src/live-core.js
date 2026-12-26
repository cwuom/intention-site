/* 浏览器里实时更新用的纯函数，不碰页面，方便测试 */
(function (root) {
  'use strict';
  const LIMIT = 9;
  const weight = { repo: 0, release: 1, push: 2 };
  // 按东八区算日期，和构建时一致
  const day = stamp => new Date(Date.parse(stamp) + 8 * 3600e3).toISOString().slice(0, 10);
  const utc = stamp => new Date(stamp).toISOString().replace(/\.\d+Z$/, 'Z');

  function decode(text) {
    return text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&amp;/g, '&').trim();
  }

  function splitTitle(title) {
    const at = title.indexOf('：');
    return at > 4 && at < title.length - 1 ? [title.slice(0, at), title.slice(at + 1)] : [title, ''];
  }

  // 订阅源很大，标题和链接都在每篇的开头。读到第一篇已知文章就够了，不必等全文
  function readFeed(text, { home, known }) {
    const posts = [];
    const parts = text.split('<entry>').slice(1);
    for (const part of parts) {
      const link = /<link\b[^>]*\bhref="([^"]+)"/.exec(part);
      if (!link) return { posts, done: false };
      const url = decode(link[1]);
      if (known.includes(url)) return { posts, done: true };
      const title = /<title[^>]*>([\s\S]*?)<\/title>/.exec(part), published = /<published>([^<]+)<\/published>/.exec(part);
      if (!title || !published) return { posts, done: false };
      if (!url.startsWith(home) || !Date.parse(published[1])) continue;
      const [head, tail] = splitTitle(decode(title[1]));
      posts.push({ url, title: head, subtitle: tail, date: day(published[1]) });
    }
    return { posts, done: text.includes('</feed>') };
  }

  // 自己的公开仓库：总 Star、每个仓库的 Star，以及上次构建之后的新仓库和推送
  function readRepos(items, { hide }) {
    const own = items.filter(item => !item.fork && !item.private);
    const log = [];
    own.filter(item => !hide.includes(item.name)).forEach(item => {
      const base = { repo: item.name, url: item.html_url };
      log.push({ ...base, type: 'repo', at: item.created_at }, { ...base, type: 'push', at: item.pushed_at });
    });
    return { stars: own.reduce((sum, item) => sum + item.stargazers_count, 0), full: items.length < 100,
      each: Object.fromEntries(own.map(item => [item.name, item.stargazers_count])), log };
  }

  function readReleases(events, { user, hide, release }) {
    return events.filter(event => event.type === 'ReleaseEvent' && event.payload && event.payload.action === 'published').map(event => {
      const [owner, repo] = event.repo.name.split('/'), item = event.payload.release;
      const rule = release[repo] ? new RegExp(release[repo]) : /^(?!ci-|nightly|latest$)/;
      if (owner !== user || hide.includes(repo) || item.draft || item.prerelease || !rule.test(item.tag_name)) return null;
      const prefix = [repo, 'NeriPlayer'].find(name => item.tag_name.startsWith(`${name}-`));
      return { repo, type: 'release', at: utc(item.published_at || event.created_at), url: item.html_url, tag: prefix ? item.tag_name.slice(prefix.length + 1) : item.tag_name };
    }).filter(Boolean);
  }

  // 规则和构建脚本相同：同一仓库同一天只留最重要的一条，每个仓库最多两条
  function mergeLog(current, fresh, since) {
    const best = new Map();
    [...current, ...fresh.filter(item => item.at > since)].sort((a, b) => b.at.localeCompare(a.at)).forEach(item => {
      const key = `${item.repo} ${day(item.at)}`, kept = best.get(key);
      if (!kept || weight[item.type] < weight[kept.type]) best.set(key, item);
    });
    const seen = {};
    return [...best.values()].sort((a, b) => b.at.localeCompare(a.at)).filter(item => (seen[item.repo] = (seen[item.repo] || 0) + 1) <= 2).slice(0, LIMIT);
  }

  const safe = url => /^https:\/\/(github\.com|blog\.kano\.kim)\//.test(url);
  const api = { day, readFeed, readRepos, readReleases, mergeLog, splitTitle, safe };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IntentionLive = api;
})(typeof window === 'undefined' ? globalThis : window);
