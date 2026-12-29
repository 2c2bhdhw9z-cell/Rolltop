#!/usr/bin/env python3
"""python3 tools/try.py notes [--lamp] [--width 1300] [--height 820]: opens one app on an empty account and takes a screenshot (tests/shots/<app>.png)."""
import argparse, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from try_rolltop import desk
a = argparse.ArgumentParser(description=__doc__); a.add_argument('app', nargs='?'); a.add_argument('--lamp', action='store_true'); a.add_argument('--width', type=int, default=1300); a.add_argument('--height', type=int, default=820); o = a.parse_args()
with desk(apps=[o.app] if o.app else None, light='lamp' if o.lamp else 'day', width=o.width, height=o.height) as d:
    if o.app: d.open(o.app); d.page.wait_for_timeout(600)
    d.shot(o.app or 'desk'); print('errors:', d.errors or 'none')
