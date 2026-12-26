'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const live = require('../src/live-core.js');
const HOME = 'https://blog.kano.kim/';
const entry = (slug, title, at) => `<entry><title>${title}</title><link href="${HOME}posts/${slug}/" rel="alternate"/><published>${at}</published></entry>`;
const repo = (name, extra = {}) => ({ name, fork: false, private: false, html_url: `https://github.com/cwuom/${name}`, stargazers_count: 1, created_at: '2026-01-01T00:00:00Z', pushed_at: '2026-01-02T00:00:00Z', ...extra });

test('days follow China time, like the build', () => {
  assert.equal(live.day('2026-12-22T15:59:59Z'), '2026-12-22');
  assert.equal(live.day('2026-12-22T16:00:00Z'), '2026-12-23');
});

test('the feed is read only up to the first known post', () => {
  const known = [`${HOME}posts/old/`];
  const text = `<feed>${entry('new', '新文章的标题：副标题', '2026-12-22T17:00:00Z')}${entry('old', '旧', '2026-12-01T00:00:00Z')}${entry('older', '更旧', '2026-11-01T00:00:00Z')}`;
  assert.deepEqual(live.readFeed(text, { home: HOME, known }), { done: true, posts: [{ url: `${HOME}posts/new/`, title: '新文章的标题', subtitle: '副标题', date: '2026-12-23' }] });
});

test('a half-received entry waits for more data instead of being misread', () => {
  const text = `<feed>${entry('new', '标题', '2026-12-22T00:00:00Z')}<entry><title>还没传完`;
  const result = live.readFeed(text, { home: HOME, known: [] });
  assert.equal(result.done, false);
  assert.equal(result.posts.length, 1);
});

test('posts from other sites are ignored and entities are decoded', () => {
  const foreign = '<entry><title>x</title><link href="https://example.com/a"/><published>2026-12-22T00:00:00Z</published></entry>';
  const result = live.readFeed(`<feed>${foreign}${entry('a', 'A &amp; B', '2026-12-22T00:00:00Z')}</feed>`, { home: HOME, known: [] });
  assert.deepEqual(result.posts.map(post => post.title), ['A & B']);
});

test('stars leave out forks, and hidden repositories never reach the log', () => {
  const result = live.readRepos([repo('NeriPlayer', { stargazers_count: 10 }), repo('blog', { stargazers_count: 2 }), repo('copy', { fork: true, stargazers_count: 99 })], { hide: ['blog'] });
  assert.equal(result.stars, 12);
  assert.deepEqual([...new Set(result.log.map(item => item.repo))], ['NeriPlayer']);
});

test('releases skip drafts, prereleases, CI tags and other owners', () => {
  const event = (tag, extra = {}, name = 'cwuom/Kantodo') => ({ type: 'ReleaseEvent', created_at: '2026-12-22T00:00:00Z', repo: { name }, payload: { action: 'published', release: { tag_name: tag, draft: false, prerelease: false, published_at: '2026-12-22T00:00:00Z', html_url: 'https://github.com/x', ...extra } } });
  const events = [event('v1.0.0'), event('ci-12'), event('v2', { draft: true }), event('v3', { prerelease: true }), event('v4', {}, 'someone/Kantodo'), { type: 'PushEvent' }];
  assert.deepEqual(live.readReleases(events, { user: 'cwuom', hide: [], release: {} }).map(item => item.tag), ['v1.0.0']);
});

test('the log keeps one entry per repository and day, two per repository, nine in all', () => {
  const push = (name, at) => ({ repo: name, type: 'push', at, url: '' });
  const release = { repo: 'a', type: 'release', at: '2026-12-22T01:00:00Z', url: '' };
  const days = ['2026-12-20T01:00:00Z', '2026-12-21T01:00:00Z', '2026-12-22T02:00:00Z'].map(at => push('a', at));
  const merged = live.mergeLog(days, [release], '2026-12-21T12:00:00Z');
  assert.deepEqual(merged.map(item => [item.type, live.day(item.at)]), [['release', '2026-12-22'], ['push', '2026-12-21']]);
  assert.equal(live.mergeLog([], Array.from({ length: 20 }, (_, i) => push(`r${i}`, '2026-12-22T00:00:00Z')), '2026-01-01T00:00:00Z').length, 9);
  assert.equal(live.mergeLog([], [push('late', '2026-12-01T00:00:00Z')], '2026-12-02T00:00:00Z').length, 0);
});

test('only GitHub and blog links are accepted from the network', () => {
  assert.ok(live.safe('https://github.com/cwuom/x') && live.safe('https://blog.kano.kim/posts/x/'));
  for (const url of ['javascript:alert(1)', 'http://github.com/x', 'https://github.com.evil.test/x', 'https://evil.test/https://github.com/']) assert.ok(!live.safe(url), url);
});
