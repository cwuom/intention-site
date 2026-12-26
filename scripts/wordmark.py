"""首屏的 INTENTION：字形来自得意黑，过去一年的每一天从字母上沿长出一根线

线和字用同一个倾角。所有天都排在有笔画的位置上，字母之间的空隙不放线，所以不会漏掉哪一天。
"""
from __future__ import annotations

import math

from fontTools.pens.basePen import BasePen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

RISE = 760  # 线区的总高，单位与字形一致（1000 = 1em）
LEFT_LIMIT = .43  # 左半边上方是三行标语，线最高只到线区的这个比例


class Flatten(BasePen):
    """把轮廓拆成线段，供逐列扫描上沿"""

    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.segments = []

    def _moveTo(self, point):
        self.start = self.last = point

    def _lineTo(self, point):
        self.segments.append((self.last, point))
        self.last = point

    def _curveToOne(self, a, b, c):
        p = self.last
        for step in range(1, 13):
            t = step / 12
            k = 1 - t
            self._lineTo(tuple(k ** 3 * p[i] + 3 * k * k * t * a[i] + 3 * k * t * t * b[i] + t ** 3 * c[i] for i in (0, 1)))

    def _closePath(self):
        if self.last != self.start:
            self._lineTo(self.start)


def number(value: float) -> str:
    return f'{value:.1f}'.rstrip('0').rstrip('.')


def scale_days(counts: list, columns: list, width: float, limit: float) -> list:
    """按 0.75 次方压一压峰值，再整体缩放，保证左半边不顶到文案"""
    peak = max(counts) or 1
    values = [(count / peak) ** .75 for count in counts]
    left = max((value for value, x in zip(values, columns) if x < width * .52), default=0)
    factor = min(1, limit / left) if left else 1
    return [value * factor for value in values]


class Wordmark:
    def __init__(self, font_path, word: str = 'INTENTION'):
        font = TTFont(font_path)
        glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
        self.slope = math.tan(math.radians(-font['post'].italicAngle))
        self.cap = font['OS/2'].sCapHeight
        self.letters = []
        x = 0
        for char in word:
            glyph = glyphs[cmap[ord(char)]]
            bounds = BoundsPen(glyphs)
            glyph.draw(bounds)
            flat = Flatten(glyphs)
            glyph.draw(TransformPen(flat, (1, 0, -self.slope, 1, x, 0)))
            self.letters.append({'char': char, 'glyph': glyph, 'x': x, 'bounds': bounds.bounds, 'segments': flat.segments,
                                 'from': min(p[0] for line in flat.segments for p in line), 'to': max(p[0] for line in flat.segments for p in line)})
            x += glyph.width
        self.glyphs = glyphs
        self.left = min(letter['x'] + letter['bounds'][0] for letter in self.letters)
        self.width = max(letter['x'] + letter['bounds'][2] for letter in self.letters) - self.left

    def top(self, letter: dict, u: float) -> float | None:
        hits = []
        for (x1, y1), (x2, y2) in letter['segments']:
            if min(x1, x2) <= u < max(x1, x2):
                hits.append(y1 + (y2 - y1) * (u - x1) / (x2 - x1))
        return max(hits) if hits else None

    def paths(self, baseline: float) -> list:
        """每个字母一条路径，y 轴朝下，基线在 baseline"""
        result = []
        for letter in self.letters:
            pen = SVGPathPen(self.glyphs, number)
            letter['glyph'].draw(TransformPen(pen, (1, 0, 0, -1, letter['x'] - self.left, baseline)))
            low, high = letter['bounds'][0], letter['bounds'][2]
            result.append({'char': letter['char'], 'd': pen.getCommands(), 'center': letter['x'] - self.left + (low + high) / 2})
        return result

    def lines(self, counts: list, baseline: float, rise: float = RISE, limit: float = LEFT_LIMIT) -> dict:
        inked = sum(letter['to'] - letter['from'] for letter in self.letters)
        pitch = inked / len(counts)
        bar = pitch * .6
        spans, columns, edges, index = [], [], [], 0
        for order, letter in enumerate(self.letters):
            width = letter['to'] - letter['from']
            count = len(counts) - index if order == len(self.letters) - 1 else round(width / pitch)
            step = width / count
            spans.append([round(letter['from'] - self.left, 1), round(letter['to'] - self.left, 1), index, count])
            for i in range(count):
                u = letter['from'] + step * i + (step - bar) / 2
                tops = [top for top in (self.top(letter, u + bar * k / 4) for k in range(5)) if top is not None]
                columns.append(u - self.left)
                edges.append(min(tops) if tops else self.cap)
            index += count
        parts = []
        for value, u, edge in zip(scale_days(counts, columns, self.width, limit), columns, edges):
            if value:
                height = value * rise
                x = u + self.left + edge * self.slope - self.left
                parts.append(f'M{number(x)} {number(baseline - edge + 1)}l{number(height * self.slope)} -{number(height)}h{number(bar)}l-{number(height * self.slope)} {number(height)}z')
        return {'d': ''.join(parts), 'spans': spans}


def pair_days(counts: list) -> list:
    """手机上一天不到一个像素，两天并成一根"""
    counts = counts[len(counts) % 2:]
    return [a + b for a, b in zip(counts[::2], counts[1::2])]
