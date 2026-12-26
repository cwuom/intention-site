"""把得意黑裁成标题真正用到的字，顺便改掉内部名称（OFL 的保留字体名）"""
from __future__ import annotations

import io
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

NAME = 'Intention Headline'
# 数字和基本标点总是带上，页面里实时更新的数字也用这套字
ALWAYS = ''.join(map(chr, range(0x20, 0x7f))) + '×°·—–“”‘’…，。、：；！？（）《》'


def headline(source: Path, text: str) -> tuple[bytes, str]:
    # 不改写修改时间：字没变，文件名里的哈希就不变，每小时重建也不用让人重下字体
    font = TTFont(source, lazy=False, recalcTimestamp=False)
    options = subset.Options()
    options.layout_features = ['kern', 'liga', 'calt', 'ccmp', 'locl', 'mark', 'mkmk', 'tnum']
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.notdef_outline = True
    options.hinting = False
    worker = subset.Subsetter(options)
    worker.populate(text=''.join(sorted(set(text) | set(ALWAYS))))
    worker.subset(font)
    for record in font['name'].names:
        if record.nameID in (1, 3, 4):
            record.string = NAME
        elif record.nameID == 6:
            record.string = NAME.replace(' ', '')
    try:
        import brotli  # noqa: F401
        flavor = 'woff2'
    except ImportError:
        flavor = 'woff'
    font.flavor = flavor
    buffer = io.BytesIO()
    font.save(buffer)
    return buffer.getvalue(), flavor


def missing(source: Path, text: str) -> set:
    known = TTFont(source, lazy=True).getBestCmap()
    return {char for char in text if not char.isspace() and ord(char) not in known}
