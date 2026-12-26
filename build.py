"""生成可以直接放到 GitHub Pages 的静态站点

页面里的链接全部是相对地址，放在根目录、子路径或自定义域名下都能用。
SITE_URL 给出线上地址时，额外写入 canonical、hreflang、og:url 和 sitemap。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / 'scripts'))

import fonts  # noqa: E402
import render  # noqa: E402
from wordmark import Wordmark  # noqa: E402

SRC = ROOT / 'src'
HEADLINE = ROOT / 'assets/fonts/SmileySans-Oblique.woff'
PAGES = {'zh': 'index.html', 'en': 'en.html'}
STYLES = ['base', 'reverse', 'sections', 'stage', 'route', 'sound', 'demos', 'eggs', 'hover']
SCRIPTS = ['core', 'motion-policy', 'live-core', 'site', 'hover', 'demos', 'eggs', 'live']
PLEX = [('IBM Plex Sans', 400, 'IBMPlexSans-400'), ('IBM Plex Sans', 600, 'IBMPlexSans-600'),
        ('IBM Plex Mono', 400, 'IBMPlexMono-400'), ('IBM Plex Mono', 500, 'IBMPlexMono-500')]
# 没有写在标题标签里、但也用标题字体的文案
HEADLINE_KEYS = ['ccPrompt', 'ccPass', 'ccFail', 'fcCurve', 'eggDone', 'bpHit']
LICENSES = ['SmileySans-OFL.txt', 'IBMPlex-OFL.txt']
# 中文页的弯引号、破折号、省略号和间隔号交给中文字体，否则会变成半角
LATIN = {'zh': 'U+0000-00B6,U+00B8-00FF,U+2190-2193,U+2212', 'en': 'U+0000-00FF,U+2013-2014,U+2018-201D,U+2026,U+2190-2193,U+2212'}


def minify(source: str, loader: str) -> bytes:
    if os.environ.get('INTENTION_DEV'):
        return source.encode('utf-8')
    target = 'chrome90,edge90,firefox90,safari14' if loader == 'css' else 'es2020'
    result = subprocess.run(['npm', 'exec', '--yes', '--package=esbuild@0.28.2', '--', 'esbuild', '--minify', f'--target={target}',
                             f'--loader={loader}', '--log-level=error'], input=source.encode('utf-8'), capture_output=True, check=False)
    if result.returncode:
        raise SystemExit(result.stderr.decode('utf-8'))
    return result.stdout


class Site:
    def __init__(self, destination: Path, url: str):
        self.destination, self.url = destination, url.rstrip('/')
        self.data = json.loads((SRC / 'content.json').read_text(encoding='utf-8'))
        self.live = json.loads((ROOT / 'data/live.json').read_text(encoding='utf-8'))
        if self.data['locales']['zh'].keys() != self.data['locales']['en'].keys():
            raise ValueError('Translation keys do not match')
        self.mark, self.rows = Wordmark(HEADLINE), [Wordmark(HEADLINE, 'INTEN'), Wordmark(HEADLINE, 'TION')]

    def asset(self, name: str, payload: bytes) -> str:
        path = Path(name)
        relative = f'assets/{path.stem}.{hashlib.sha256(payload).hexdigest()[:10]}{path.suffix}'
        target = self.destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(payload)
        return relative

    # —— 页面
    def compose(self, language: str) -> tuple[str, render.Page]:
        page = render.Page(self.data, self.live, language, self.mark, self.rows)
        demos = page.demos()

        def visual(key: str) -> str:
            content = (SRC / 'visuals' / f'{key}.html').read_text(encoding='utf-8')
            for marker, value in demos.items():
                content = content.replace(marker, value)
            return content

        content = (SRC / 'index.template.html').read_text(encoding='utf-8')
        content = content.replace('<!-- ICONS -->', (SRC / 'icons.html').read_text(encoding='utf-8').strip())
        for marker, value in page.markers(visual).items():
            if marker not in content:
                raise ValueError(f'{marker} is not in the template')
            content = content.replace(marker, value)
        other = 'en' if language == 'zh' else 'zh'
        words = {**page.t, 'lang': 'zh-CN' if language == 'zh' else 'en', 'otherLang': 'en' if language == 'zh' else 'zh-CN',
                 'alternate': PAGES[other], 'otherLangShort': 'EN' if language == 'zh' else '中文',
                 # 截图按语言分两套
                 'shot': language}
        content = re.sub(r'\{\{([\w.-]+)\}\}', lambda match: words[match.group(1)], content)
        return content, page

    def client_data(self, page: render.Page) -> str:
        """脚本要用的数据：只带当前语言，模板里已经写死的文案不再重复一份"""
        used = set(re.findall(r"\bt\('([\w.]+)'", ''.join((SRC / f'{name}.js').read_text(encoding='utf-8') for name in SCRIPTS)))
        used |= {'blog', 'work', 'route', 'research', 'sound', 'about', 'stackNav', 'contactNav'}
        words = {key: value for key, value in page.t.items() if (key.startswith('p.') and not key.endswith(('.hard', '.how', '.points'))) or key in used}
        github = self.live['github']
        payload = {'locales': {page.language: words}, 'projects': self.data['projects'], 'byteQuote': self.data['byteQuote'],
                   'days': {'from': self.live['days']['from'], 'counts': self.live['days']['counts'], 'spans': page.spans, 'width': round(self.mark.width),
                            'pairSpans': page.pair_spans, 'pairWidth': round(self.rows[0].width)},
                   'live': {'syncedAt': self.live['syncedAt'], 'user': self.data['live']['user'], 'feed': self.data['live']['feed'], 'home': self.data['live']['blog'],
                            'hide': self.data['live']['hide'], 'release': self.data['live']['release'], 'repos': list(github['repos']),
                            'posts': [post['url'] for post in self.live['posts']], 'log': github['log']}}
        text = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
        return text.replace('<', '\\u003c').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')

    # —— 字体和样式
    def font_faces(self, pages: list) -> tuple[dict, str]:
        titles = ''.join(body for page in pages for _, body in re.findall(r'<(h[1-4])\b[^>]*>(.*?)</\1>', page, re.S))
        marked = ''.join(body for page in pages for _, body in re.findall(r'<(\w+)\b[^>]*class="[^"]*\bhl\b[^"]*"[^>]*>(.*?)</\1>', page, re.S))
        listed = ''.join(self.data['locales'][language][key] for language in PAGES for key in HEADLINE_KEYS)
        text = render.plain(titles + marked + listed)
        lost = fonts.missing(HEADLINE, text)
        if lost:
            print(f'headline font has no glyph for: {"".join(sorted(lost))}')
        payload, flavor = fonts.headline(HEADLINE, text)
        head = self.asset(f'headline.{flavor}', payload)
        faces = {}
        for language, spread in LATIN.items():
            css = f'@font-face{{font-family:"Smiley";src:url("{Path(head).name}") format("{flavor}");font-display:swap}}\n'
            for family, weight, name in PLEX:
                file = Path(self.asset(f'{name}.woff2', (ROOT / f'assets/fonts/{name}.woff2').read_bytes())).name
                css += f'@font-face{{font-family:"{family}";src:url("{file}") format("woff2");font-weight:{weight};font-display:swap;unicode-range:{spread}}}\n'
            faces[language] = css
        return faces, head

    def links(self, language: str) -> str:
        zh, en = f'{self.url}/', f'{self.url}/{PAGES["en"]}'
        alternates = [f'<link rel="alternate" hreflang="{code}" href="{url if self.url else name}">' for code, url, name in (('zh-CN', zh, 'index.html'), ('en', en, 'en.html'))]
        if not self.url:
            return '\n'.join(alternates)
        here = zh if language == 'zh' else en
        cover = ''
        if (ROOT / 'assets/cover.png').is_file():
            image = f'{self.url}/{self.asset("cover.png", (ROOT / "assets/cover.png").read_bytes())}'
            cover = f'\n<meta property="og:image" content="{image}">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">'
        return '\n'.join([f'<link rel="canonical" href="{here}">', *alternates, f'<link rel="alternate" hreflang="x-default" href="{zh}">',
                          f'<meta property="og:url" content="{here}">']) + cover

    def build(self) -> None:
        shutil.rmtree(self.destination, ignore_errors=True)
        self.destination.mkdir(parents=True)
        composed = {language: self.compose(language) for language in PAGES}
        faces, head_font = self.font_faces([content for content, _ in composed.values()])
        css = '\n'.join((SRC / f'{name}.css').read_text(encoding='utf-8') for name in STYLES)
        script = self.asset('site.js', minify('\n'.join((SRC / f'{name}.js').read_text(encoding='utf-8') for name in SCRIPTS), 'js'))
        body_font = next(path.name for path in (self.destination / 'assets').glob('IBMPlexSans-400.*'))
        for language, (content, page) in composed.items():
            style = self.asset(f'site-{language}.css', minify(faces[language] + css, 'css'))
            preload = ''.join(f'<link rel="preload" href="{name}" as="font" type="font/{Path(name).suffix[1:]}" crossorigin>' for name in (head_font, f'assets/{body_font}'))
            content = content.replace('<!-- STYLES -->', f'{preload}\n<link rel="stylesheet" href="{style}">')
            content = content.replace('<!-- SITE_LINKS -->', self.links(language))
            content = content.replace('<!-- DATA -->', f'<script>window.IntentionData={self.client_data(page)}</script>')
            tail = f'<script defer src="{script}"></script>'
            if os.environ.get('INTENTION_DEV'):
                tail += '<script>(()=>{let v;setInterval(async()=>{try{const n=await(await fetch("version.txt",{cache:"no-store"})).text();if(v&&n!==v)location.reload();v=n}catch{}},700)})()</script>'
            content = content.replace('<!-- SCRIPTS -->', tail)
            content = re.sub(r'src="(assets/[\w-]+\.webp)"', lambda match: f'src="{self.asset(Path(match.group(1)).name, (ROOT / match.group(1)).read_bytes())}"', content)
            leftover = re.search(r'\{\{[\w.-]+\}\}|<!-- [A-Z_]+ -->', content)
            if leftover:
                raise ValueError(f'Unresolved marker in {PAGES[language]}: {leftover.group(0)}')
            (self.destination / PAGES[language]).write_text(content, encoding='utf-8')
        self.extras()

    def extras(self) -> None:
        letters = ''.join(f'<path d="{letter["d"]}"/>' for letter in self.mark.paths(self.mark.cap))
        missing = (SRC / '404.html').read_text(encoding='utf-8').replace('<!-- MARK -->', f'<svg viewBox="0 0 {self.mark.width:.0f} {self.mark.cap}" aria-hidden="true">{letters}</svg>')
        # 找不到的页面可能在任意层级，首页地址由线上地址决定，没有就退回根目录
        (self.destination / '404.html').write_text(missing.replace('{{home}}', f'{self.url}/' if self.url else '/'), encoding='utf-8')
        # 已发布的快照同时是下一次构建的备用数据
        shutil.copy2(ROOT / 'data/live.json', self.destination / 'live.json')
        robots = 'User-agent: *\nAllow: /\n'
        if self.url:
            robots += f'Sitemap: {self.url}/sitemap.xml\n'
            entries = ''.join(f'<url><loc>{self.url}/{"" if name == "index.html" else name}</loc><lastmod>{self.live["syncedAt"][:10]}</lastmod></url>' for name in PAGES.values())
            (self.destination / 'sitemap.xml').write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{entries}</urlset>\n', encoding='utf-8')
        (self.destination / 'robots.txt').write_text(robots, encoding='utf-8')
        (self.destination / '.nojekyll').touch()
        for name in LICENSES:
            shutil.copy2(ROOT / 'assets/fonts' / name, self.destination / 'assets' / name)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / '_site')
    parser.add_argument('--url', default=os.environ.get('SITE_URL', ''), help='线上地址，例如 https://example.com')
    args = parser.parse_args()
    site = Site(args.output.resolve(), args.url)
    site.build()
    for path in sorted(site.destination.rglob('*')):
        if path.is_file():
            print(f'{path.relative_to(site.destination)}: {path.stat().st_size:,} bytes')


if __name__ == '__main__':
    main()
