"""技术路线图：主线、停掉的支线和节点的坐标都在这里，单位是设计稿像素

y 越小成绩越好，只示意高低，不按比例。文字由 CSS 按同一套坐标定位。
"""
from __future__ import annotations

WIDTH, HEIGHT = 3360, 600
MAIN = [(0, 440), (960, 440), (1060, 340), (1500, 340), (1640, 200), (2690, 200), (2750, 140), (3360, 140)]
# (编号, 节点 x, 节点 y, 文字在线的上方还是下方, 文字宽度)
NODES = [('runtime', 300, 440, 'up', 300), ('first', 640, 440, 'up', 330), ('standard', 1180, 340, 'down', 290),
         ('switch', 1720, 200, 'down', 300), ('npu', 2360, 200, 'down', 330), ('retrain', 2860, 140, 'down', 320)]
# (编号, 从主线分出的点, 拐点, 停下的点, 文字在末端的右侧还是上方, 文字宽度)
BRANCHES = [('onnx', (380, 440), (450, 510), (540, 510), 'side', 230), ('large', (1240, 340), (1320, 260), (1420, 260), 'up', 260),
            ('prune', (1800, 200), (1870, 130), (1960, 130), 'up', 250), ('qnn', (2440, 200), (2540, 100), (2620, 100), 'up', 320)]


def path(points: list) -> str:
    return 'M' + 'L'.join(f'{x} {y}' for x, y in points)


def svg(drawn: bool) -> str:
    """底线和着色线各画一次，着色的那份由外层容器逐步露出来"""
    branches = ''.join(f'<path class="rm-branch" d="{path([start, bend, end])}"/><path class="rm-stop" d="M{end[0]} {end[1] - 16}v32"/>'
                       for _, start, bend, end, _, _ in BRANCHES)
    marks = ''.join(f'<path class="rm-mark" d="M{x - 11} {y - 11}h22v22h-22z"/>' for _, x, y, _, _ in NODES)
    return (f'<svg class="rm-lines{" rm-ink" if drawn else ""}" viewBox="0 0 {WIDTH} {HEIGHT}" aria-hidden="true">'
            f'{branches}<path class="rm-main" d="{path(MAIN)}"/>{marks}</svg>')


def reach(x: int, viewport: int = 1440) -> float:
    """画线的笔尖停在屏幕 62% 处；算出滚到哪里时笔尖经过 x，脚本会按实际宽度重算"""
    head = viewport * .62
    return max(0, min(1, (x - head) / (WIDTH - head))) * 100


def render(locale: dict, esc) -> str:
    items = []
    for key, x, y, side, width in NODES:
        items.append((x, f'<li class="rm-node rm-{side}" data-x="{x}" style="--x:{x};--y:{y};--w:{width};--p:{reach(x):.1f}%">'
                         f'<h4 class="hl">{esc(locale[f"rm.{key}.title"])}</h4><p>{esc(locale[f"rm.{key}.body"])}</p></li>'))
    for key, start, _, end, side, width in BRANCHES:
        items.append((start[0], f'<li class="rm-node rm-dead rm-{side}" data-x="{end[0]}" style="--x:{end[0]};--y:{end[1]};--w:{width};--p:{reach(end[0]):.1f}%">'
                                f'<h4>{esc(locale[f"rm.{key}.title"])}<span class="rm-end">{esc(locale["routeStop"])}</span></h4><p>{esc(locale[f"rm.{key}.body"])}</p></li>'))
    nodes = ''.join(item for _, item in sorted(items, key=lambda item: item[0]))
    return (f'<div class="rm" style="--map:{WIDTH}"><div class="rm-stage"><header class="rm-head"><h3>{esc(locale["routeMapTitle"])}</h3>'
            f'<p class="rm-hint">{esc(locale["routeMapHint"])}</p></header>'
            f'<div class="rm-scroller" tabindex="0" role="region" aria-label="{esc(locale["routeMapTitle"])}"><div class="rm-map">{svg(False)}'
            f'<div class="rm-draw"><div class="rm-undraw">{svg(True)}</div></div><ol class="rm-nodes">{nodes}</ol></div></div>'
            f'<p class="rm-note">{esc(locale["routeMapNote"])}</p></div></div>')
