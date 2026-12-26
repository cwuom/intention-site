"""抓取 GitHub、博客和 Telegram 的公开数据，写成页面用的快照

每个来源单独处理：失败时沿用上一份快照里的同名数据，不影响其他来源，也不会让发布中断。
"""
from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'data/live.json'
SOURCES = ('github', 'days', 'posts', 'telegram')
ATOM = '{http://www.w3.org/2005/Atom}'
AGENT = 'Mozilla/5.0 (compatible; static-site-sync/1.0)'


def fetch(url: str, headers: dict | None = None, timeout: int = 30) -> str:
    request = urllib.request.Request(url, headers={'User-Agent': AGENT, **(headers or {})})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read().decode('utf-8')


def github(path: str):
    headers = {'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'}
    token = os.environ.get('GITHUB_TOKEN')
    if token:
        headers['Authorization'] = f'Bearer {token}'
    return json.loads(fetch(f'https://api.github.com/{path}', headers))


def release_label(repo: str, tag: str) -> str:
    """去掉标签里重复的仓库名，NeriPlayer-26.12.31994 显示成 26.12.31994"""
    return re.sub(rf'^(?:{re.escape(repo)}|NeriPlayer)-', '', tag)


def pick_releases(repo: str, items: list, rules: dict) -> list:
    pattern = re.compile(rules.get(repo, r'^(?!ci-|nightly|latest$)'))
    picked = [{'tag': release_label(repo, item['tag_name']), 'at': item['published_at'], 'url': item['html_url']}
              for item in items
              if not item['draft'] and not item['prerelease'] and item['published_at'] and pattern.search(item['tag_name'])]
    return sorted(picked, key=lambda item: item['at'], reverse=True)


def china_day(stamp: str) -> str:
    return (datetime.fromisoformat(stamp.replace('Z', '+00:00')) + timedelta(hours=8)).strftime('%Y-%m-%d')


def compose_log(repos: dict, releases: dict, now: datetime, limit: int = 9) -> list:
    """新仓库、发布和推送混排；同一仓库同一天只留最重要的一条，每个仓库最多两条"""
    since = (now - timedelta(days=120)).isoformat()
    weight = {'repo': 0, 'release': 1, 'push': 2}
    items = []
    for name, repo in repos.items():
        base = {'repo': name, 'url': repo['url']}
        items.append({**base, 'type': 'repo', 'at': repo['createdAt']})
        items.append({**base, 'type': 'push', 'at': repo['pushedAt']})
        items += [{'repo': name, 'type': 'release', 'at': item['at'], 'tag': item['tag'], 'url': item['url']}
                  for item in releases.get(name, [])]
    items = [item for item in items if item['at'] >= since]
    best = {}
    # 从新到旧看，同一天里重要的顶掉次要的，同样重要时留较新的
    for item in sorted(items, key=lambda item: item['at'], reverse=True):
        key = (item['repo'], china_day(item['at']))
        if key not in best or weight[item['type']] < weight[best[key]['type']]:
            best[key] = item
    log, seen = [], {}
    for item in sorted(best.values(), key=lambda item: item['at'], reverse=True):
        if seen.get(item['repo'], 0) >= 2:
            continue
        seen[item['repo']] = seen.get(item['repo'], 0) + 1
        log.append(item)
    return log[:limit]


def sync_github(config: dict, now: datetime) -> dict:
    user = config['user']
    profile = github(f'users/{user}')
    raw = []
    for page in range(1, 6):
        batch = github(f'users/{user}/repos?per_page=100&type=owner&sort=pushed&page={page}')
        raw += batch
        if len(batch) < 100:
            break
    own = [item for item in raw if not item['fork'] and not item['private']]
    if not own:
        raise ValueError('no public repositories')
    hidden = set(config['hide'])
    repos = {item['name']: {'url': item['html_url'], 'stars': item['stargazers_count'], 'pushedAt': item['pushed_at'],
                            'createdAt': item['created_at'], 'archived': item['archived']}
             for item in own if item['name'] not in hidden}
    since = (now - timedelta(days=120)).isoformat()
    names = [name for name, item in repos.items() if name in config['track'] or item['pushedAt'] >= since]
    with ThreadPoolExecutor(8) as pool:
        listed = pool.map(lambda name: github(f'repos/{user}/{name}/releases?per_page=60'), names)
        releases = {name: pick_releases(name, items, config['release']) for name, items in zip(names, listed)}
    for name, items in releases.items():
        if items:
            repos[name]['release'] = items[0]
    log = compose_log(repos, releases, now)
    shown = {*config['track'], *(item['repo'] for item in log)}
    return {'followers': profile['followers'], 'stars': sum(item['stargazers_count'] for item in own),
            'repos': {name: item for name, item in repos.items() if name in shown}, 'log': log}


def parse_days(page: str) -> dict:
    """公开贡献页：格子和提示文字用 id 对应，只含访客能看到的次数"""
    dates = {}
    for cell in re.findall(r'<td[^>]*data-date=[^>]*>', page):
        date, key = re.search(r'data-date="([\d-]+)"', cell), re.search(r'\bid="([^"]+)"', cell)
        if date and key:
            dates[key.group(1)] = date.group(1)
    counts = {}
    for key, text in re.findall(r'<tool-tip[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<', page):
        if key in dates:
            number = re.match(r'\s*([\d,]+) contribution', text)
            counts[dates[key]] = int(number.group(1).replace(',', '')) if number else 0
    days = sorted(counts)
    if len(days) < 300 or not any(counts.values()):
        raise ValueError(f'unexpected contribution calendar: {len(days)} days')
    return {'from': days[0], 'counts': [counts[day] for day in days]}


def split_title(title: str) -> tuple[str, str]:
    head, mark, tail = title.partition('：')
    return (head, tail) if mark and len(head) > 4 else (title, '')


def parse_posts(feed: str, home: str) -> list:
    posts = []
    for entry in ET.fromstring(feed).iter(f'{ATOM}entry'):
        url = next((link.get('href', '') for link in entry.iter(f'{ATOM}link') if link.get('rel', 'alternate') == 'alternate'), '')
        if not url.startswith(home):
            continue
        body = re.sub(r'<pre.*?</pre>', '', entry.findtext(f'{ATOM}content') or '', flags=re.S)
        text = html.unescape(re.sub(r'<[^>]+>', '', body))
        # 中文按字、西文按词计，每分钟约 400 个
        units = len(re.findall(r'[\u3400-\u9fff]', text)) + len(re.findall(r'[A-Za-z0-9]+', text))
        title, subtitle = split_title((entry.findtext(f'{ATOM}title') or '').strip())
        published = datetime.fromisoformat((entry.findtext(f'{ATOM}published') or '').replace('Z', '+00:00'))
        posts.append({'url': url, 'title': title, 'subtitle': subtitle, 'summary': (entry.findtext(f'{ATOM}summary') or '').strip(),
                      'date': published.astimezone(timezone(timedelta(hours=8))).strftime('%Y-%m-%d'),
                      'at': published.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
                      'tags': [node.get('term', '') for node in entry.iter(f'{ATOM}category')],
                      'minutes': max(1, round(units / 400))})
    if not posts:
        raise ValueError('feed has no posts')
    return sorted(posts, key=lambda post: post['at'], reverse=True)


def parse_channel(page: str) -> int:
    match = re.search(r'class="tgme_page_extra"[^>]*>\s*([\d\s\u00a0,]+)\s*(?:subscriber|member)', page)
    if not match:
        raise ValueError('subscriber count not found')
    return int(re.sub(r'\D', '', match.group(1)))


def sync_telegram(channels: list, before: dict) -> dict:
    def read(name: str) -> int | None:
        try:
            return parse_channel(fetch(f'https://t.me/{name}'))
        except Exception as error:  # 单个频道失败只影响自己
            print(f'telegram/{name}: {error}', file=sys.stderr)
            return None
    with ThreadPoolExecutor(4) as pool:
        fresh = {name: value for name, value in zip(channels, pool.map(read, channels)) if value is not None}
    if not fresh:
        raise ValueError('no channel could be read')
    return {name: fresh.get(name, before.get(name)) for name in channels if name in fresh or name in before}


def load_previous(places: list) -> dict:
    """依次尝试已发布的快照和仓库里的快照，取第一份能用的"""
    for place in places:
        if not place:
            continue
        try:
            data = json.loads(fetch(place) if re.match(r'https?://', place) else Path(place).read_text(encoding='utf-8'))
            if isinstance(data, dict) and all(key in data for key in SOURCES):
                return data
        except Exception as error:
            print(f'previous snapshot {place}: {error}', file=sys.stderr)
    return {}


def sync(config: dict, previous: dict, now: datetime) -> tuple[dict, list]:
    stamp = now.strftime('%Y-%m-%dT%H:%M:%SZ')
    jobs = {
        'github': lambda: sync_github(config, now),
        'days': lambda: parse_days(fetch(f'https://github.com/users/{config["user"]}/contributions')),
        'posts': lambda: parse_posts(fetch(config['feed']), config['blog']),
        'telegram': lambda: sync_telegram(config['channels'], previous.get('telegram', {})),
    }
    result, failed, times = {}, [], dict(previous.get('times', {}))
    with ThreadPoolExecutor(len(jobs)) as pool:
        tasks = {name: pool.submit(job) for name, job in jobs.items()}
    for name, task in tasks.items():
        try:
            result[name], times[name] = task.result(), stamp
        except Exception as error:
            print(f'{name}: {type(error).__name__}: {error}', file=sys.stderr)
            if name not in previous:
                raise SystemExit(f'{name} failed and there is no earlier snapshot to fall back on')
            result[name] = previous[name]
            failed.append(name)
    return {'syncedAt': stamp, 'times': times, **result}, failed


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--previous', action='append', default=[], help='上一份快照的地址或路径，可以给多个')
    parser.add_argument('--output', type=Path, default=OUTPUT)
    args = parser.parse_args()
    config = json.loads((ROOT / 'src/content.json').read_text(encoding='utf-8'))['live']
    data, failed = sync(config, load_previous([*args.previous, str(OUTPUT)]), datetime.now(timezone.utc))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'{args.output}: {len(data["github"]["repos"])} repos, {len(data["posts"])} posts, {sum(data["days"]["counts"])} contributions'
          + (f'; kept old {", ".join(failed)}' if failed else ''))


if __name__ == '__main__':
    main()
