"""把文案和快照拼成页面片段"""
from __future__ import annotations

import html
import math
import random
import re
from datetime import datetime, timedelta, timezone

import routemap
from wordmark import RISE, Wordmark, pair_days

CHINA = timezone(timedelta(hours=8))
FILTERS = ['all', 'ml', 'android', 'desktop', 'systems', 'xposed', 'early']
# 从界面往下排到处理器，编号对应 stackZone1..4
ROW_RISE = 430  # 窄屏第一行上方的线区高度
STACK_ORDER = [('rendering', 1), ('android', 1), ('audio', 1), ('sync', 1), ('ml', 1), ('engineering', 1), ('xposed', 2), ('reverse', 2),
               ('usb-kernel', 3), ('kernel', 3), ('virtualization', 4)]
CHANNELS = [('neriplayer_ci', 'NeriPlayer'), ('wekit_ci', 'WeKit'), ('ono_ci', 'ONO')]
MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()
ASM = """_intention_main:
  stp   x29, x30, [sp, #-0x20]!
  mov   x29, sp
  adrp  x0, curiosity@PAGE
  ldr   x0, [x0, curiosity@PAGEOFF]
  bl    _build_client
  cbz   w0, .Ltake_apart
  bl    _ship
.Ltake_apart:
  bl    _trace_every_byte
  ldp   x29, x30, [sp], #0x20
  ret"""


def esc(value) -> str:
    return html.escape(str(value), quote=True)


def plain(value: str) -> str:
    return html.unescape(re.sub(r'<[^>]+>', '', value))


def icon(name: str) -> str:
    return f'<svg aria-hidden="true"><use href="#i-{name}"/></svg>'


def out(url: str) -> str:
    """外链属性；只接受 https，快照里的地址也走这里"""
    if not url.startswith('https://'):
        raise ValueError(f'unexpected link: {url}')
    return f'href="{esc(url)}" target="_blank" rel="noopener noreferrer"'


def shapes(letters: list) -> str:
    return ''.join(f'<path d="{letter["d"]}"/>' for letter in letters)


def hexes(letters: list, baseline: float) -> str:
    """字的背面：每个字母写上它的 ASCII 码"""
    return ''.join(f'<text x="{letter["center"]:.0f}" y="{baseline - 340:.0f}">{ord(letter["char"]):02X}</text>' for letter in letters)


class Page:
    def __init__(self, data: dict, live: dict, language: str, wordmark: Wordmark, rows: list):
        self.data, self.live, self.language, self.mark, self.rows = data, live, language, wordmark, rows
        self.t = data['locales'][language]

    # —— 小工具
    def fill(self, key: str, **values) -> str:
        text = self.t[key]
        for name, value in values.items():
            text = text.replace(f'{{{name}}}', str(value))
        return text

    def number(self, value: int) -> str:
        return f'{value:,}'

    def day(self, stamp: str, year: bool = False) -> str:
        moment = datetime.fromisoformat(stamp.replace('Z', '+00:00')).astimezone(CHINA) if 'T' in stamp else datetime.fromisoformat(stamp)
        if self.language == 'en':
            return f'{moment.day} {MONTHS[moment.month - 1]}' + (f' {moment.year}' if year else '')
        return (f'{moment.year} 年 ' if year else '') + f'{moment.month} 月 {moment.day} 日'

    def post_text(self, post: dict) -> dict:
        """标题和摘要：有当前语言的译文就用，没有就用原文并标出语言"""
        override = self.data['postText'].get(post['url'], {}).get(self.language, {})
        foreign = self.language == 'en' and not override
        return {**{key: post[key] for key in ('title', 'subtitle', 'summary')}, **override, 'lang': ' lang="zh-CN"' if foreign else ''}

    # —— 首屏
    def hero(self) -> dict:
        days = self.live['days']
        counts = days['counts']
        baseline = RISE + self.mark.cap
        view = f'0 0 {self.mark.width:.0f} {baseline}'
        letters = self.mark.paths(baseline)
        wide = self.mark.lines(counts, baseline)
        self.spans = wide['spans']
        art = (f'<svg class="wm wm-wide" viewBox="{view}" role="img" aria-label="INTENTION"><g id="wm-letters">{shapes(letters)}</g>'
               f'<path class="wm-lines" id="wm-days" d="{wide["d"]}"/></svg>')
        xray = f'<svg class="wm wm-wide" viewBox="{view}"><use href="#wm-letters"/><use class="wm-days" href="#wm-days"/>{hexes(letters, RISE + self.mark.cap)}</svg>'
        # 窄屏拆成两行，每行各自撑满宽度，第一行的上沿长线，一根线是两天
        first, second = self.rows
        base = ROW_RISE + first.cap
        pairs = first.lines(pair_days(counts), base, ROW_RISE, 1)
        self.pair_spans = pairs['spans']
        top, bottom = first.paths(base), second.paths(second.cap)
        views = f'0 0 {first.width:.0f} {base}', f'0 0 {second.width:.0f} {second.cap}'
        art += (f'<div class="wm-rows" aria-hidden="true"><svg class="wm" viewBox="{views[0]}"><g id="wm-top">{shapes(top)}</g><path class="wm-lines" id="wm-pairs" d="{pairs["d"]}"/></svg>'
                f'<svg class="wm" viewBox="{views[1]}"><g id="wm-bottom">{shapes(bottom)}</g></svg></div>')
        xray += (f'<div class="wm-rows"><svg class="wm" viewBox="{views[0]}"><use href="#wm-top"/><use class="wm-days" href="#wm-pairs"/>{hexes(top, base)}</svg>'
                 f'<svg class="wm" viewBox="{views[1]}"><use href="#wm-bottom"/>{hexes(bottom, second.cap)}</svg></div>')
        total = self.number(sum(counts))
        legend = (f'<p class="hero-legend"><span>{self.fill("legendCount", n=total)}</span>{"" if self.language == "zh" else " "}<span class="legend-day">{esc(self.t["legendLine"])}</span>'
                  f'<span class="legend-pair">{esc(self.t["legendPair"])}</span></p>')
        github, telegram = self.live['github'], self.live['telegram']
        items = [('stars', 'numbersStars', github['stars'], 'https://github.com/cwuom?tab=repositories'),
                 ('followers', 'numbersFollowers', github['followers'], 'https://github.com/cwuom?tab=followers'),
                 ('telegram', 'numbersTelegram', telegram.get('ouom_pub'), 'https://t.me/ouom_pub')]
        numbers = ''.join(f'<a {out(url)} data-live="{key}">{self.fill(text, n=self.number(value))}</a>' for key, text, value, url in items if value is not None)
        statement = ' '.join(f'{byte:02x}' for byte in plain(self.t['heroStatement']).encode('utf-8'))
        return {'<!-- WORDMARK -->': art, '<!-- WORDMARK_XRAY -->': xray, '<!-- HERO_LEGEND -->': legend,
                '<!-- HERO_NUMBERS -->': f'<p class="hero-numbers" id="social-stats" aria-label="{esc(self.t["statsTitle"])}">{numbers}</p>',
                '<!-- XRAY_STATEMENT -->': statement, '<!-- XRAY_ASM -->': esc(ASM),
                '<!-- FOOTER_MARK -->': self.footer_mark()}

    def footer_mark(self) -> str:
        """页脚大字：每个字母单独一块，正面是字形，背面是它的 ASCII 码"""
        mark, parts = self.mark, []
        for index, (letter, shape) in enumerate(zip(mark.letters, mark.paths(mark.cap))):
            left, right = letter['x'] - mark.left + letter['bounds'][0], letter['x'] - mark.left + letter['bounds'][2]
            parts.append(f'<span class="fl" data-char="{letter["char"]}" style="--i:{index};left:{left / mark.width * 100:.3f}%;width:{(right - left) / mark.width * 100:.3f}%">'
                         f'<span class="fl-body"><svg class="fl-face" viewBox="{left:.1f} 0 {right - left:.1f} {mark.cap}"><path d="{shape["d"]}"/></svg><span class="fl-byte">{ord(letter["char"]):02X}</span></span></span>')
        return f'<div class="fl-row" style="--ratio:{mark.width / mark.cap:.4f}">{"".join(parts)}</div>'

    # —— 近来
    def latest(self) -> dict:
        posts = []
        for index, post in enumerate(self.live['posts'][:5]):
            text = self.post_text(post)
            meta = (f'<p class="post-meta"><time datetime="{esc(post["date"])}">{self.day(post["date"], year=not index)}</time>'
                    f'<span>{self.fill("postMinutes", n=post["minutes"])}</span></p>')
            link = f'<a {out(post["url"])}{text["lang"]}>{esc(text["title"])}</a>'
            subtitle = f'<p class="post-sub"{text["lang"]}>{esc(text["subtitle"])}</p>' if text['subtitle'] else ''
            if index:
                posts.append(f'<li class="post" data-post="{esc(post["url"])}">{meta}<h3>{link}</h3>{subtitle}</li>')
            else:
                posts.append(f'<article class="post lead" data-post="{esc(post["url"])}">{meta}<h3>{link}</h3>{subtitle}<p class="post-summary"{text["lang"]}>{esc(text["summary"])}</p></article>')
        rows = ''.join(f'<li><a {out(item["url"])}><time datetime="{esc(item["at"])}">{self.day(item["at"])}</time><strong>{esc(item["repo"])}</strong><span>{esc(self.log_text(item))}</span></a></li>'
                       for item in self.live['github']['log'])
        synced = self.live['syncedAt']
        moment = datetime.fromisoformat(synced.replace('Z', '+00:00')).astimezone(CHINA)
        stamp = f'{self.day(synced)} {moment:%H:%M}'
        return {'<!-- BLOG_POSTS -->': f'{posts[0]}<ol class="post-list">{"".join(posts[1:])}</ol>',
                '<!-- WORKLOG -->': f'<ol class="worklog-list">{rows}</ol>',
                '<!-- UPDATED_AT -->': f'<p class="updated" data-live="updated"><time datetime="{esc(synced)}">{esc(self.fill("updatedAt", time=stamp))}</time></p>'}

    def log_text(self, item: dict) -> str:
        return self.fill('logRelease', tag=item['tag']) if item['type'] == 'release' else self.t['logRepo' if item['type'] == 'repo' else 'logPush']

    # —— 作品
    def facts(self, project: dict) -> str:
        """卡片上的实时数字：Star、最近的正式发布，没有发布就写最近一次推送"""
        repo = self.live['github']['repos'].get(project['repo'])
        if not repo:
            return ''
        parts = [f'<span data-live="repo-stars" data-repo="{esc(project["repo"])}">{self.fill("factStar" if repo["stars"] == 1 else "factStars", n=self.number(repo["stars"]))}</span>']
        if repo.get('release'):
            release = repo['release']
            parts.append(f'<a {out(release["url"])}>{esc(self.fill("factRelease", tag=release["tag"], date=self.day(release["at"])))}</a>')
        elif not repo['archived']:
            recent = repo['pushedAt'] >= (datetime.now(timezone.utc) - timedelta(days=300)).isoformat()
            parts.append(f'<span>{esc(self.fill("factPush", date=self.day(repo["pushedAt"], year=not recent)))}</span>')
        return ''.join(parts)

    def hard(self, problem: str, answer: str, labels: tuple = ('caseHard', 'caseHow')) -> str:
        """一个难点和对应的做法"""
        return (f'<dl class="hard"><div><dt>{esc(self.t[labels[0]])}</dt><dd>{esc(problem)}</dd></div>'
                f'<div><dt>{esc(self.t[labels[1]])}</dt><dd>{esc(answer)}</dd></div></dl>')

    @staticmethod
    def pairs(items: list) -> str:
        """小标题加一句说明，作品底下的细节和 NeriPlayer 每一章都用"""
        return ''.join(f'<div><dt>{esc(name)}</dt><dd>{esc(text)}</dd></div>' for name, text in items)

    def plates(self, visual) -> str:
        # run 是停屏期间要滚过的路程，单位是屏高的百分之一；tone 决定这一屏和顶栏的颜色
        cards = []
        for project in self.data['projects']:
            key, name = project['id'], esc(project['name'])
            art = '<img class="plate-icon" src="assets/neriplayer.webp" width="240" height="240" alt="" loading="lazy" decoding="async">' if key == 'neri' else ''
            hard = '' if key == 'neri' else self.hard(self.t[f'p.{key}.hard'], self.t[f'p.{key}.how'])
            site = f'<a class="text-link" {out(project["site"])}>{esc(self.t["officialSite"])}{icon("up")}</a>' if project.get('site') else ''
            points = '' if key == 'neri' else f'\n <dl class="plate-points">{self.pairs(self.t[f"p.{key}.points"])}</dl>'
            cards.append(f'''<article class="plate" id="project-{key}" data-project="{key}" data-categories="{' '.join(project['categories'])}" data-tone="{project['tone']}" data-run style="--run:{project['run']}">
<div class="plate-card">
 <div class="plate-copy">{art}
  <p class="plate-facts"><span class="plate-status">{esc(self.t[f"p.{key}.status"])}</span>{self.facts(project)}</p>
  <h3><a {out(project['url'])}>{name}</a></h3>
  <p class="plate-tagline">{esc(self.t[f"p.{key}.tagline"])}</p>
  <p class="plate-summary">{esc(self.t[f"p.{key}.summary"])}</p>{hard}
  <p class="plate-actions"><button class="button plate-detail" type="button" data-detail="{key}" aria-haspopup="dialog">{esc(self.t["projectRead"])}{icon("expand")}</button><a class="text-link" {out(project['url'])}>GitHub{icon("up")}</a>{site}</p>
 </div>
 <div class="plate-visual">{visual(key)}</div>{points}
</div>
</article>''')
        return '\n'.join(cards)

    def filters(self) -> str:
        projects = self.data['projects']
        count = {key: len(projects) if key == 'all' else sum(key in project['categories'] for project in projects) for key in FILTERS}
        return ''.join(f'<button type="button" data-filter="{key}" aria-pressed="{str(key == "all").lower()}">{esc(self.t[key])}<small>{count[key]}</small></button>' for key in FILTERS)

    # —— 三个新演示的图形
    def demos(self) -> dict:
        slope = self.mark.slope

        def lane(seed: float, up: bool) -> str:
            # 固定的几个正弦叠出起伏，像一段有停顿的演唱和一段持续的伴奏；是示意图，不是测量数据
            parts, count = [], 80
            for i in range(count):
                phrase = max(0, math.sin(i * .16 + .4)) ** .6 if up else .55 + .3 * math.sin(i * .09 + 1)
                height = 112 * max(.03, phrase * (.55 + .45 * abs(math.sin(i * 1.7 + seed) * math.cos(i * .53 + seed))))
                x, lean = i * 8 + 1, height * slope
                parts.append(f'M{x} {120 if up else 0}l{lean if up else -lean:.1f} {-height if up else height:.1f}h4.6l{-lean if up else lean:.1f} {height if up else -height:.1f}z')
            return f'<path d="{"".join(parts)}"/>'

        lines = ''.join(f'<p class="la-line hl" lang="{esc(line["lang"])}" data-end="{line["end"]}">'
                        + ''.join(f'<span data-at="{at}">{esc(word)}</span>' for word, at in line['text']) + '</p>' for line in self.data['lines'])
        kinds = {'n': 'kt-name', 't': 'kt-when', 'm': 'kt-more'}
        tasks = []
        for index, task in enumerate(self.data['tasks']):
            tokens = ''.join(f'<mark class="{kinds[token[1]]}">{esc(token[0])}</mark>' if len(token) > 1 else esc(token[0]) for token in task[self.language])
            name, when, more = task[f'{self.language}Out']
            rows = [('ktTitle', name, 'kt-name'), ('ktTime', when, 'kt-when')] + ([('ktMore', more, 'kt-more')] if more else [])
            tasks.append(f'<div class="kt-task" data-task="{index}"><p class="kt-input hl">{tokens}</p><dl>'
                         + ''.join(f'<div class="{kind}"><dt>{esc(self.t[label])}</dt><dd>{esc(value)}</dd></div>' for label, value, kind in rows) + '</dl></div>')
        more = {f'<!-- NP_{key.upper()} -->': f'<dl class="np-more">{self.pairs(self.t[f"np.{key}.more"])}</dl>' for key in ('ios', 'usb', 'vocal', 'sync', 'mods', 'saf')}
        spec = ''.join(f'<div><dt class="hl">{esc(big)}</dt><dd>{esc(text)}</dd></div>' for big, text in self.t['np.home.spec'])
        wave, row = self.race(96, 74)
        return {**more, '<!-- NP_SPEC -->': f'<dl class="np-spec">{spec}</dl>', '<!-- DK_WAVE -->': self.wave(110), '<!-- NP_TICKS -->': self.ticks(), '<!-- NP_FIELD -->': self.field(40, 25), '<!-- WK_LAYERS -->': self.layers(), '<!-- KN_SLABS -->': self.slabs(), '<!-- NP_WAVE -->': wave, '<!-- NP_RACE -->': row, '<!-- VS_VOICE -->': lane(.7, True), '<!-- VS_BACK -->': lane(2.1, False), '<!-- LA_LINES -->': lines, '<!-- KT_LINES -->': ''.join(tasks)}

    def wave(self, count: int, tall: int = 34) -> str:
        """一条没有断过的声音，画两层：底下是整条，上面是已经放过的部分"""
        lean, middle = self.mark.slope, tall / 2 + 1
        bars = ''
        for i in range(count):
            height = tall * (.24 + .76 * abs(math.sin(i * .37 + .6) * math.cos(i * .11 + .2)))
            x, half = i * 8 + 6, height / 2
            bars += f'M{x - half * lean:.1f} {middle + half:.1f}L{x + half * lean:.1f} {middle - half:.1f}'
        art = f'<svg viewBox="0 0 {count * 8 + 8} {tall + 2}" preserveAspectRatio="none"><path d="{bars}"/></svg>'
        return f'{art}<b class="dk-fill">{art}</b>'

    def ticks(self) -> str:
        """两排刻度：上排是手机发出的帧，下排是解码器取走的帧，中间的连线对应同一个时刻"""
        slope, rows, links = self.mark.slope, {'phone': [], 'dac': []}, []
        for index in range(-24, 150):
            x, major = index * 12, index % 10 == 0
            tall = 46 if major else 22
            rows['phone'].append(f'M{x} 60l{tall * slope:.1f} -{tall}')
            rows['dac'].append(f'M{x} 120l-{tall * slope:.1f} {tall}')
            if major:
                links.append(f'M{x} 60V120')
        return (f'<svg class="np-ruler" width="1500" height="180" viewBox="0 0 1500 180" aria-hidden="true"><path class="np-row np-phone" d="{"".join(rows["phone"])}"/>'
                f'<g class="np-links"><path d="{"".join(links)}"/></g><g class="np-dac"><path class="np-row" d="{"".join(rows["dac"])}"/></g></svg>')

    def field(self, columns: int, rows: int, key: str = 'np') -> str:
        """一片斜线，一道是一首歌或者一个方法；画两层，处理过的那一层按列从左往右亮起来。图案只写一格，靠平铺铺满"""
        lean, wide, high = 9 * self.mark.slope, columns * 18, rows * 12

        def layer(name: str) -> str:
            return (f'<svg viewBox="0 0 {wide} {high}" preserveAspectRatio="none"><defs><pattern id="{key}-{name}" width="18" height="12" patternUnits="userSpaceOnUse">'
                    f'<path d="M5 10.6l{lean:.1f} -9h5.4l-{lean:.1f} 9z"/></pattern></defs><rect width="{wide}" height="{high}" style="fill:url(#{key}-{name})"/></svg>')
        return f'{layer("todo")}<span class="{key}-fill">{layer("done")}</span>'

    def layers(self) -> str:
        """WeKit 的三层：功能、框架、宿主。宿主里是编出来的混淆名，每格两个名字，升级前一个，升级后一个；
        连线从框架底边伸到被找到的那一格，坐标都是百分数，跟着容器缩放"""
        columns, rows = 8, 4
        found = [[(0, 1), (2, 0), (3, 2), (4, 1), (6, 0), (7, 2)], [(1, 0), (2, 2), (4, 0), (5, 1), None, (6, 2)]]
        pick, taken = random.Random(33), set()

        def name() -> str:
            while True:
                word = pick.choice('abcdefghkmnpqrstuvwxyz') + pick.choice('abcdefghkmnpqrstuvwxyz0123456789') + '.' + pick.choice('abcdefghkmnpqrstuvwxyz')
                if word not in taken:
                    taken.add(word)
                    return word

        items = ''.join(f'<li data-k="{index}"><span>{esc(text)}</span><i></i></li>' for index, text in enumerate(self.t['wkItems']))
        jobs = ''.join(f'<li><b class="hl">{esc(title)}</b><small>{esc(text)}</small></li>' for title, text in self.t['wkJobs'])
        cells = ''
        for row in range(rows - 1):
            for column in range(columns):
                marks = ''.join(f' data-{key}="{places.index((column, row))}"' for key, places in zip('ab', found) if (column, row) in places)
                cells += f'<span{marks} data-old="{name()}">{name()}</span>'
        wires = ''
        for index in range(6):
            ends = [f'{(place[0] + .5) / columns * 100:.2f},{(place[1] + 1) / rows * 100 + 3:.2f}' if place else '' for place in (found[0][index], found[1][index])]
            start = (index + .5) / 6 * 100
            miss = '' if ends[1] else ' data-miss'
            ends[1] = ends[1] or f'{start + 1.5:.2f},21'
            path = f'M{start:.2f} 0L{ends[1].replace(",", " ")}'
            wires += f'<path{miss} data-k="{index}" data-x="{start:.2f}" data-a="{ends[0]}" data-b="{ends[1]}" d="{path}"/>'
        return (f'<b class="wk-label hl">{esc(self.t["wkL1"])}</b><ul class="wk-items">{items}</ul>'
                f'<b class="wk-label hl">{esc(self.t["wkL2"])}</b><ul class="wk-jobs">{jobs}</ul>'
                f'<b class="wk-label hl">{esc(self.t["wkL3"])}</b><div class="wk-host">{cells}<svg viewBox="0 0 100 100" preserveAspectRatio="none">{wires}</svg></div>')

    @staticmethod
    def slabs() -> str:
        """三块叠起来的板：系统、虚拟化层、处理器。用等轴测画，u 和 v 是板面上 -1 到 1 的坐标"""
        middle, wide, deep, thick = 210, 200, 92, 18

        def ring(y: float, corners: list) -> str:
            return 'M' + 'L'.join(f'{middle + (u - v) * wide / 2:.1f} {y + (u + v) * deep / 2:.1f}' for u, v in corners) + 'z'

        def box(y: float, u0: float, v0: float, u1: float, v1: float) -> str:
            return ring(y, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])

        parts = []
        for index, y in ((2, 440), (1, 272), (0, 104)):
            marks = [
                # 两个开着的窗口
                box(y, -.78, -.7, .02, .24) + box(y, -.78, -.7, .02, -.5) + box(y, .2, -.34, .8, .74) + box(y, .2, -.34, .8, -.14),
                # 一圈圈往里收的入口
                ''.join(box(y, -size, -size, size, size) for size in (.74, .56, .38)),
                # 每个核心一格
                ''.join(box(y, u, v, u + .32, v + .32) for u in (-.82, -.39, .06, .49) for v in (-.82, -.39, .06, .49)),
            ][index]
            hole = '' if index == 2 else f'<path class="kn-hole" d="{box(y, -.13, -.13, .13, .13)}"/>'
            parts.append(f'<g class="kn-slab" data-layer="{index}"><path class="kn-left" d="M{middle - wide} {y}l{wide} {deep}v{thick}l-{wide} -{deep}z"/><path class="kn-right" d="M{middle + wide} {y}l-{wide} {deep}v{thick}l{wide} -{deep}z"/>'
                         f'<path class="kn-top" d="{box(y, -1, -1, 1, 1)}"/><path class="kn-marks" d="{marks}"/>{hole}</g>')
        cube = '<g class="kn-packet"><path d="M0 -13L15 -5L0 3L-15 -5z"/><path d="M-15 -5L0 3V20L-15 12z"/><path d="M15 -5L0 3V20L15 12z"/></g>'
        return f'<svg class="kn-art" viewBox="0 0 420 562" aria-hidden="true">{"".join(parts)}<path class="kn-beam" d="M{middle} 104V440"/>{cube}</svg>'

    def race(self, count: int, tall: int) -> tuple:
        """三条一样的声音，波形只写一遍，其余都引用它"""
        whole = self.wave(count, tall)
        view, path = re.search(r'viewBox="([^"]+)"', whole)[1], re.search(r'<path d="[^"]+"/>', whole)[0].replace('<path', '<path id="np-wave"')
        art = f'<svg viewBox="{view}" preserveAspectRatio="none"><use href="#np-wave"/></svg>'
        return f'<svg class="np-defs" width="0" height="0"><defs>{path}</defs></svg>', f'{art}<b class="dk-fill">{art}</b>'

    # —— 听感
    def overtones(self) -> str:
        """七根泛音，人声唱到的地方被挖掉一截；示意图，不是测量数据"""
        lost, back = [], []
        # 三句唱词，每根泛音被盖住的位置略有错开
        voice = lambda x: max(0, math.sin(x * 9.6 - .9)) ** .55
        for row in range(7):
            y, weight = 24 + row * 42, 27 - row * 2.6
            edges = {'lost': ([], []), 'back': ([], [])}
            for step in range(121):
                x = step / 120
                body = weight * (.62 + .38 * math.cos(x * 5 + row * 1.3)) * (1 - .25 * x)
                sung = voice(x + row * .022) * (.8 + .2 * math.sin(row * 2.2 + 1))
                shake = 1 + .22 * math.sin(step * 1.9 + row)
                for key, depth in (('lost', min(1, .92 * sung * shake)), ('back', .3 * sung)):
                    half = max(.35, body * (1 - depth)) / 2
                    edges[key][0].append(f'{x * 720:.0f} {y - half:.1f}')
                    edges[key][1].append(f'{x * 720:.0f} {y + half:.1f}')
            for key, target in (('lost', lost), ('back', back)):
                target.append('M' + 'L'.join(edges[key][0] + edges[key][1][::-1]) + 'z')
        rows = ''.join(f'<path style="--i:{i}" d="{d}"/>' for i, d in enumerate(back))
        return f'<svg class="sd-tones" viewBox="0 0 720 292" aria-hidden="true"><g class="sd-back">{rows}</g><path class="sd-lost" d="{"".join(lost)}"/></svg>'

    def bass(self) -> str:
        """28 个频段：原来是整首压低 5.1 dB 再抬低音，现在只压 1.25 dB。低频按底鼓实测的净提升画"""
        bars = []
        for index in range(28):
            hz = 40 * 2 ** (index / 3.1)
            shelf = 1 / (1 + (hz / 100) ** 4)
            tall = 46 + 26 * abs(math.sin(index * 1.33 + .6)) + (14 if index < 4 else 0) - index * .7
            old, new = -5.1 + (5.1 + .19) / .916 * shelf, -1.25 + (1.25 + 1.69) / .916 * shelf
            bars.append(f'<span style="--h:{tall:.0f}%;--old:{10 ** (old / 20):.3f};--new:{10 ** (new / 20):.3f}"><i></i></span>')
        t = self.t
        return (f'<div class="sd-eq" data-mode="new"><div class="seg" role="group" aria-label="{esc(t["sd.bass.aria"])}"><button type="button" data-mode="old" aria-pressed="false">{esc(t["sd.bass.old"])}</button>'
                f'<button type="button" data-mode="new" aria-pressed="true">{esc(t["sd.bass.new"])}</button></div><div class="sd-bars" aria-hidden="true">{"".join(bars)}</div></div>')

    def response(self) -> str:
        """44.1 → 48 kHz 的频率响应：线性插值按 sinc² 算，多相滤波器取研究记录里的数值"""
        place = lambda khz, db: f'{khz * 32:.1f} {24 - db * 32:.1f}'
        linear = [(khz / 4, 40 * math.log10(math.sin(math.pi * khz / 4 / 44.1) / (math.pi * khz / 4 / 44.1)) if khz else 0) for khz in range(81)]
        phase = [(0, 0), (18, 0), (19, -.004), (19.5, -.008), (19.8, -.08), (20, -.22)]
        grid = ''.join(f'<path d="M0 {24 - db * 32}H640"/><text x="652" y="{29 - db * 32}">{db}{" dB" if not db else ""}</text>' for db in (0, -3, -6))
        axis = ''.join(f'<text x="{khz * 32}" y="258" text-anchor="{"end" if khz == 20 else "middle"}">{khz}{" kHz" if khz == 20 else ""}</text>' for khz in (5, 10, 15, 20))
        below, above = 'L'.join(place(*point) for point in linear), 'L'.join(place(*point) for point in phase)
        return (f'<svg class="sd-curve" viewBox="0 0 712 264" role="img" aria-label="{esc(self.t["sd.rate.fig"])}"><g class="sd-grid">{grid}{axis}</g>'
                f'<path class="sd-gap" d="M{above}L{"L".join(place(*point) for point in linear[::-1])}z"/><path class="sd-old" d="M{below}"/><path class="sd-new" d="M{above}"/>'
                f'<text class="sd-name" x="470" y="150" text-anchor="end">{esc(self.t["sd.bass.old"])}</text><text class="sd-name" x="470" y="17" text-anchor="end">{esc(self.t["sd.bass.new"])}</text></svg>')

    def pair(self, before: str, after: str, unit: str, note: str) -> str:
        arrow = '<svg class="pair-arrow" viewBox="0 0 40 24" aria-hidden="true"><path d="M2 12h34M26 3l10 9-10 9"/></svg>'
        return (f'<div class="pair"><p><span class="hl pair-from">{before}</span>{arrow}<strong class="hl pair-to">{after}</strong><span class="pair-unit">{unit}</span></p>'
                f'<p class="pair-note">{esc(note)}</p></div>')

    def sound(self) -> str:
        t = self.t
        docs = 'https://github.com/cwuom/NeriPlayer/blob/master/docs/research/'
        dull = next(url for url, item in self.data['postText'].items() if item['en']['title'].startswith('Why the accompaniment'))
        labels = ('sd.why', 'sd.how')

        def card(key: str, tone: str, url: str, figure: str, pairs: str, extra: str = '') -> str:
            return (f'<article class="sd sd-{key}" data-tone="{tone}"><div class="sd-copy"><h3>{esc(t[f"sd.{key}.title"])}</h3>{self.hard(t[f"sd.{key}.why"], t[f"sd.{key}.how"], labels)}'
                    f'<p class="more"><a class="text-link" {out(url)}>{esc(t["routeRead"])}{icon("up")}</a></p></div>'
                    f'<div class="sd-figure">{figure}<div class="sd-pairs">{pairs}</div>{extra}<p class="sd-note">{esc(t[f"sd.{key}.note"])}</p></div></article>')

        tones = f'{self.overtones()}<p class="sd-note">{esc(t["sd.dull.fig"])}</p>'
        blind = '<div class="sd-blind"><span class="sd-dots" aria-hidden="true">' + '<i></i>' * 10 + '<i class="tie"></i>' * 2 + f'</span><p>{esc(t["sd.dull.c"])}</p></div>'
        return (card('dull', 'blue', dull, tones, self.pair('3.67', '2.56', 'dB', t['sd.dull.a']) + self.pair('15.1', '9.0', '%', t['sd.dull.b']), blind)
                + card('bass', 'ink', docs + 'audio-dsp.md', f'{self.bass()}<p class="sd-note">{esc(t["sd.bass.fig"])}</p>', self.pair('0.19', '1.69', 'dB', t['sd.bass.a']))
                + card('rate', 'paper', docs + 'usb-exclusive-output.md', self.response(), self.pair('−6.3', '−0.22', 'dB', t['sd.rate.a'])))

    # —— 技术路线
    def sheets(self) -> str:
        t = self.t
        docs = 'https://github.com/cwuom/NeriPlayer/blob/master/docs/'
        posts = self.data['postText']
        find = lambda text: next(url for url, item in posts.items() if text in item['en']['title'])
        aligned = find('timed word by word')

        def copy(key: str, url: str) -> str:
            body = ''.join(f'<p>{esc(t[f"rs.{key}.p{i}"])}</p>' for i in (1, 2))
            return f'<div class="rs-copy"><h3>{esc(t[f"rs.{key}.title"])}</h3>{body}<p class="more"><a class="text-link" {out(url)}>{esc(t["routeRead"])}{icon("up")}</a></p></div>'

        rounds = ''.join(f'<li class="hl{" rs-released" if i in (3, 5, 10) else ""}">{i}<span class="sr-only"> {esc(t["rs.align.released"] if i in (3, 5, 10) else t["rs.align.kept"])}</span></li>' for i in range(1, 11))
        error = ''.join(f'<li><strong class="hl">{value} s</strong><i style="--v:{value / 3.017:.4f}"></i><span>{esc(self.fill("rs.align.round", n=i))}</span></li>' for i, value in ((1, 3.017), (2, .346)))
        align = f'<div class="rs-figure"><ul class="rs-bars">{error}</ul><ol class="rs-rounds">{rounds}</ol><p class="rs-note">{esc(t["rs.align.rounds"])}</p></div>'
        upload = (f'<div class="rs-figure"><h4>{esc(t["rs.sync.chart"])}</h4><ul class="rs-bars"><li><strong class="hl">544 KB</strong><i style="--v:1"></i><span>V4</span></li>'
                  f'<li><strong class="hl">{esc(t["rs.sync.v5"])}</strong><i style="--v:{1 / 544:.4f}"></i><span>V5</span></li></ul><p class="rs-note">{esc(t["rs.sync.note"])}</p></div>')
        scores = self.data['scores']
        width, height, step = 880, 290, 880 / len(scores)
        bars = []
        for index, (pulls, score) in enumerate(scores):
            tall = height * score / 100
            label = self.fill('rs.quality.step', pr=pulls, score=score) if pulls else self.fill('rs.quality.start' if not index else 'rs.quality.end', score=score)
            bars.append(f'<path style="--i:{index}" d="M{index * step:.1f} {height}l{tall * self.mark.slope:.1f} -{tall:.1f}h{step * .56:.1f}l-{tall * self.mark.slope:.1f} {tall:.1f}z"><title>{esc(label)}</title></path>')
        quality = (f'<div class="rs-figure rs-scores"><svg viewBox="0 0 {width + 60} {height}" role="img" aria-label="{esc(t["rs.quality.chart"])}">{"".join(bars)}</svg>'
                   f'<p class="rs-ends"><strong class="hl">{scores[0][1]}</strong><strong class="hl">{scores[-1][1]}</strong></p><p class="rs-note">{esc(t["rs.quality.chart"])}</p></div>')
        blocks = [('align', 'paper', aligned, align), ('sync', 'ink', docs + 'research/data-sync.md', upload), ('quality', 'paper', docs + 'architecture/maintainability.md', quality)]
        return ''.join(f'<article class="rs rs-{key}" data-tone="{tone}"><div class="rs-inner">{copy(key, url)}{figure}</div></article>' for key, tone, url, figure in blocks)

    def route(self) -> dict:
        links = [url for url, item in self.data['postText'].items() if item['en']['title'].startswith(('Removing vocals', 'Why the accompaniment'))]
        titles = {post['url']: self.post_text(post)['title'] for post in self.live['posts']}
        sources = ''.join(f'<a class="text-link" {out(url)}>{esc(titles.get(url) or self.data["postText"][url]["en"]["title"])}{icon("up")}</a>' for url in links)
        return {'<!-- ROUTE_MAP -->': routemap.render(self.t, esc) + f'<p class="rm-sources"><span>{esc(self.t["routeSources"])}</span>{sources}</p>',
                '<!-- ROUTE_SHEETS -->': self.sheets()}

    # —— 研究、技术栈、联系
    def research(self) -> dict:
        rule = self.data['research']
        picked = [post for post in self.live['posts'] if post['url'] in rule['urls'] or rule['tag'] in post['tags']]
        articles = []
        for post in picked:
            text, case = self.post_text(post), self.data['cases'].get(post['url'], {}).get(self.language)
            if case:
                articles.append(f'<article class="case"><p class="case-figure"><strong class="hl">{esc(case["big"])}</strong><span>{esc(case["unit"])}</span></p>'
                                f'<div class="case-copy"><p class="article-date"><time datetime="{esc(post["date"])}">{self.day(post["date"], year=True)}</time></p>'
                                f'<h3><a {out(post["url"])}{text["lang"]}>{esc(text["title"])}</a></h3></div>{self.hard(case["hard"], case["how"])}</article>')
                continue
            articles.append(f'<article class="article"><p class="article-date"><time datetime="{esc(post["date"])}">{self.day(post["date"], year=True)}</time></p>'
                            f'<h3><a {out(post["url"])}{text["lang"]}>{esc(text["title"])}</a></h3><p{text["lang"]}>{esc(text["subtitle"])}</p></article>')
        areas = ''.join(f'<div class="area"><h3>{esc(self.t[f"researchArea{i}"])}</h3><p>{esc(self.t[f"researchArea{i}D"])}</p></div>' for i in range(1, 5))
        cells = []
        for index, value in enumerate(self.data['byteQuote'].encode('ascii')[:28]):
            char = 'space' if value == 32 else chr(value)
            cells.append(f'<button type="button" style="--i:{index}" aria-pressed="{str(index == 0).lower()}" tabindex="{0 if index == 0 else -1}" aria-label="{esc(self.t["byteWord"])} {index}, HEX {value:02X}, ASCII {esc(char)}">'
                         f'<span class="byte-hx">{value:02X}</span><span class="byte-ch hl">{"␠" if value == 32 else esc(chr(value))}</span></button>')
        return {'<!-- DIVE_TITLE -->': self.decoded(self.t['researchTitle']), '<!-- DIVE_BYTES -->': self.byte_rows(), '<!-- RESEARCH_ARTICLES -->': ''.join(articles), '<!-- RESEARCH_AREAS -->': areas,
                '<!-- BYTE_GRID -->': f'<div class="byte-grid" id="byte-grid" role="group" aria-label="{esc(self.t["byteAria"])}">{"".join(cells)}</div>'}

    def decoded(self, title: str) -> str:
        """标题的每个字叠着自己的 UTF-8 字节，滚动时字节退场、字出现"""
        words, index = [], 0
        for word in title.split(' '):
            cells = ''
            for char in word:
                codes = ''.join(f'<i>{byte:02X}</i>' for byte in char.encode('utf-8'))
                cells += f'<span class="dc" style="--i:{index}"><span class="dc-hx">{codes}</span><span class="dc-ch">{esc(char)}</span></span>'
                index += 1
            words.append(f'<span class="dc-word">{cells}</span>')
        return f'<span class="sr-only">{esc(title)}</span><span class="dc-line" aria-hidden="true">{" ".join(words)}</span>'

    def byte_rows(self) -> str:
        """场景背景里来回移动的几行字节，内容就是首屏那句话"""
        data = plain(self.t['heroStatement'] + self.t['aboutP1']).encode('utf-8')
        return ''.join(f'<p style="--r:{row}">{" ".join(f"{byte:02X}" for byte in data[row * 18:row * 18 + 18])}</p>' for row in range(4))

    def stack(self) -> str:
        groups = {group['id']: group for group in self.data['stacks']}
        if set(groups) != {key for key, _ in STACK_ORDER}:
            raise ValueError('STACK_ORDER does not match content.json stacks')
        layers, zone, total = [], 0, len(STACK_ORDER)
        light = sum(1 for _, layer_zone in STACK_ORDER if layer_zone < 3)
        for depth, (key, layer_zone) in enumerate(STACK_ORDER):
            group, marker = groups[key], ''
            if layer_zone != zone:
                zone = layer_zone
                marker = f'<span class="layer-zone">{esc(self.t[f"stackZone{zone}"])}</span>'
            # 内核以下换成白字，底色从一开始就够深；其上逐层加深但保持深色字可读
            deep = layer_zone >= 3
            tone = 84 + 8 * (depth - light) if deep else 52 * depth / (light - 1)
            chips = ''.join(f'<li>{esc(tag)}</li>' for tag in group['tags'])
            links = ''.join(f'<a {out(item["url"])}>{esc(item["label"])}{icon("up")}</a>' for item in group['sources'])
            # 栈往下长：最先被调用的在最上面，编号从大到小，最深的一帧是 #00
            layers.append(f'''<details class="layer{" deep" if deep else ""}" style="--tone:{tone:.0f}%" data-stack="{key}">
 <summary>{marker}<span class="layer-no hl" aria-hidden="true">#{total - 1 - depth:02d}</span><span class="layer-title hl">{esc(group["title"])}</span><span class="layer-label">{esc(self.t[f"stack.{key}.label"])}<code aria-hidden="true">{esc(group["call"])}()</code></span><span class="layer-toggle" aria-hidden="true"></span></summary>
 <div class="layer-body"><ul class="tag-list">{chips}</ul><p>{esc(self.t[f"stack.{key}.body"])}</p><p class="layer-note">{esc(self.t[f"stack.{key}.note"])}</p><p class="layer-sources"><span>{esc(self.t["stackSources"])}</span>{links}</p></div>
</details>''')
        return ''.join(layers)

    def channels(self) -> str:
        counts = self.live['telegram']
        return ''.join(f'<a class="channel" {out(f"https://t.me/{key}")}><span>{name}</span><span class="channel-handle">@{key}</span>'
                       + (f'<strong class="hl">{self.number(counts[key])}</strong>' if key in counts else '') + '</a>' for key, name in CHANNELS)

    def markers(self, visual) -> dict:
        total = len(self.data['projects'])
        return {**self.hero(), **self.latest(), **self.route(), **self.research(), '<!-- FILTERS -->': self.filters(),
                '<!-- PROJECT_PLATES -->': self.plates(visual), '<!-- PROJECT_COUNT -->': f'{esc(self.t["showing"])} {total} / {total}',
                '<!-- STACK_LAYERS -->': self.stack(), '<!-- SOUND_CARDS -->': self.sound(), '<!-- CHANNELS -->': self.channels()}
