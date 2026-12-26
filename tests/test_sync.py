import json
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import sync  # noqa: E402

NOW = datetime(2026, 12, 23, 12, tzinfo=timezone.utc)
CONFIG = json.loads((ROOT / 'src/content.json').read_text(encoding='utf-8'))['live']
BEFORE = {'syncedAt': 'x', 'times': {name: 'earlier' for name in sync.SOURCES}, 'github': {'stars': 1}, 'days': {'from': 'x', 'counts': [1]},
          'posts': [{'url': 'x'}], 'telegram': {'ouom_pub': 5}}


def calendar(days: int, text: str = '3 contributions on day') -> str:
    from datetime import date, timedelta
    first = date(2026, 1, 1)
    return ''.join(f'<td data-date="{first + timedelta(i)}" id="c{i}"></td><tool-tip for="c{i}">{text if i else "No contributions on day"}</tool-tip>' for i in range(days))


class Parsing(unittest.TestCase):
    def test_calendar(self):
        result = sync.parse_days(calendar(330))
        self.assertEqual((result['from'], result['counts'][:3], len(result['counts'])), ('2026-01-01', [0, 3, 3], 330))
        self.assertEqual(sync.parse_days(calendar(330, '1,204 contributions'))['counts'][1], 1204)

    def test_calendar_rejects_a_changed_page(self):
        for page in ('', calendar(20), calendar(330, 'No contributions')):
            with self.assertRaises(ValueError):
                sync.parse_days(page)

    def test_channel(self):
        self.assertEqual(sync.parse_channel('<div class="tgme_page_extra">6 618 subscribers</div>'), 6618)
        with self.assertRaises(ValueError):
            sync.parse_channel('<div class="tgme_page_extra">@name</div>')

    def test_posts(self):
        feed = ('<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>很长的标题：副标题</title><link href="https://blog.kano.kim/posts/a/"/>'
                '<published>2026-12-22T17:00:00Z</published><summary>摘要</summary><content>&lt;p&gt;' + '字' * 800 + '&lt;/p&gt;</content></entry>'
                '<entry><title>x</title><link href="https://example.com/"/><published>2026-12-22T17:00:00Z</published></entry></feed>')
        [post] = sync.parse_posts(feed, 'https://blog.kano.kim/')
        self.assertEqual((post['title'], post['subtitle'], post['date'], post['minutes']), ('很长的标题', '副标题', '2026-12-23', 2))


class Log(unittest.TestCase):
    def test_one_per_day_two_per_repository(self):
        repos = {'a': {'url': 'u', 'createdAt': '2026-12-20T01:00:00Z', 'pushedAt': '2026-12-22T05:00:00Z'}}
        releases = {'a': [{'tag': 'v2', 'at': '2026-12-22T01:00:00Z', 'url': 'r'}, {'tag': 'v1', 'at': '2026-12-21T01:00:00Z', 'url': 'r'}]}
        log = sync.compose_log(repos, releases, NOW)
        self.assertEqual([(item['type'], item.get('tag')) for item in log], [('release', 'v2'), ('release', 'v1')])


class Fallback(unittest.TestCase):
    def test_every_source_down_keeps_the_previous_snapshot(self):
        with mock.patch.object(sync, 'fetch', side_effect=OSError('offline')), mock.patch('sys.stderr'):
            data, failed = sync.sync(CONFIG, BEFORE, NOW)
        self.assertEqual(sorted(failed), sorted(sync.SOURCES))
        self.assertEqual({name: data[name] for name in sync.SOURCES}, {name: BEFORE[name] for name in sync.SOURCES})
        self.assertEqual(data['times'], BEFORE['times'])

    def test_no_snapshot_at_all_stops_the_build(self):
        with mock.patch.object(sync, 'fetch', side_effect=OSError('offline')), mock.patch('sys.stderr'), self.assertRaises(SystemExit):
            sync.sync(CONFIG, {}, NOW)

    def test_one_channel_down_keeps_its_old_count(self):
        def fetch(url, *_):
            if url.endswith('/b'):
                raise OSError('offline')
            return '<div class="tgme_page_extra">10 subscribers</div>'
        with mock.patch.object(sync, 'fetch', side_effect=fetch), mock.patch('sys.stderr'):
            self.assertEqual(sync.sync_telegram(['a', 'b', 'c'], {'b': 7}), {'a': 10, 'b': 7, 'c': 10})


if __name__ == '__main__':
    unittest.main()
