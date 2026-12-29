"""How close the scripted flight comes to the oak: the distance from the path to the nearest wood and foliage.

  python tools/flightcheck.py [--min 1.0] [--dump tree.json]

Builds a dev page of the working tree (build/flight_dev.html; only a dev build shows the oak's skeleton), reads the branches
and the flight path from it and prints the closest passes. Exit code 1 if the path comes nearer than --min metres.
Run it after every change of the flight (src/core/world.js) or of the oak (src/tree.js)."""
import argparse, json, subprocess, sys
from pathlib import Path
import numpy as np
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(Path(__file__).parent))
from browser import block_analytics, chrome
from gpulock import gpu_lock

ROOT = Path(__file__).resolve().parent.parent
LEAF = 0.25    # leaves reach this far from their twig (m)


def read_page():
    out = ROOT / "build" / "flight_dev.html"
    subprocess.run([sys.executable, str(ROOT / "tools" / "build.py"), "--dev", "--out", str(out)], check=True, stdout=subprocess.DEVNULL)
    with gpu_lock(), sync_playwright() as p, chrome(p) as b:
        c = b.new_context(viewport={"width": 640, "height": 360})
        block_analytics(c)
        g = c.new_page()
        g.goto(out.as_uri() + "?capture")
        g.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=60000)
        if g.evaluate("BG.error"):
            sys.exit(f"the page failed: {g.evaluate('BG.error')}")
        # segments: level (+10 for roots), x y z r at both ends
        segs = g.evaluate("""() => { const o = []; for (const b of BRANCHES) for (let k = 0; k + 7 < b.N.length; k += 7)
          o.push([b.lvl + (b.root ? 10 : 0), ...b.N.slice(k, k + 4), ...b.N.slice(k + 7, k + 11)]); return o; }""")
        path = g.evaluate("() => { const o = []; for (let t = 0; t <= 60; t += 0.1) o.push([t, ...BG.flightPos(t)]); return o; }")
        if g.evaluate("BG.error"):
            sys.exit(f"the page failed: {g.evaluate('BG.error')}")
        y0 = g.evaluate("BRANCHES[0].N[1]") - 3.2      # the ground under the oak: its leader starts 3.2 m up (tree.js)
    # the trunk is a mesh of its own: a stout post around it, wider at the foot and under the limbs
    trunk = [[0, 0, y0 - 1, 0, 1.75, 0, y0 + 1, 0, 1.35], [0, 0, y0 + 1, 0, 1.35, 0, y0 + 2.5, 0, 1.45], [0, 0, y0 + 2.5, 0, 1.45, 0, y0 + 4.9, 0, 1.75]]
    return np.array(segs + trunk), np.array(path)


def distance(p, s):
    a, d = s[:, 1:4], s[:, 5:8] - s[:, 1:4]
    t = np.clip(((p - a) * d).sum(1) / np.maximum((d * d).sum(1), 1e-9), 0, 1)
    return (np.linalg.norm(p - a - d * t[:, None], axis=1) - np.maximum(s[:, 4], s[:, 8])).min()     # (the thicker end counts)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--min", type=float, default=1.0)
    ap.add_argument("--dump", help="also write the skeleton and the path as JSON")
    a = ap.parse_args()
    segs, path = read_page()
    if a.dump:
        Path(a.dump).write_text(json.dumps({"b": segs.tolist(), "f": path.tolist()}))
    leafy = segs[(segs[:, 0] > 1) & (segs[:, 0] < 10)]
    rows = [(t, distance(np.array(p), segs), distance(np.array(p), leafy) - LEAF) for t, *p in path if np.hypot(p[0], p[2]) < 30]
    for name, k in (("wood", 1), ("leaves", 2)):
        r = min(rows, key=lambda r: r[k])
        print(f"{name:7} {r[k]:5.2f} m at {r[0]:4.1f} s")
    low = [r for r in rows if min(r[1], r[2]) < a.min]
    if low:
        print(f"FAILED: nearer than {a.min} m from {low[0][0]:.1f} to {low[-1][0]:.1f} s")
    sys.exit(bool(low))


if __name__ == "__main__":
    main()
