import sys
import time
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))

import fonts  # noqa: E402

SOURCE = ROOT / 'assets/fonts/SmileySans-Oblique.woff'


class Headline(unittest.TestCase):
    def test_the_same_words_give_the_same_file(self):
        first = fonts.headline(SOURCE, '逆向与安全')
        with mock.patch('time.time', return_value=time.time() + 3600):
            self.assertEqual(first, fonts.headline(SOURCE, '逆向与安全'))


if __name__ == '__main__':
    unittest.main()
