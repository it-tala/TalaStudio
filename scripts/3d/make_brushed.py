# Brushed-metal normal map for TS_HANDLE (tileable, 512 px = BRUSH_TILE_M on the part): satin strokes running along U,
# fine hairlines plus a few wider bands, so a pull shows brushing when the camera is close. Output: JPEG, OpenGL normal.
import numpy as np
from PIL import Image
import sys
rng = np.random.default_rng(7)
N = 512
h = np.zeros((N, N))
y = np.arange(N)
for scale, amp, count in [(1, 1.0, 900), (3, 0.8, 260), (9, 0.6, 60)]:
    for _ in range(count):
        row = rng.integers(0, N); x0 = rng.integers(0, N); ln = rng.integers(N // 6, N)
        w = rng.uniform(0.5, 1.5) * scale
        prof = np.exp(-0.5 * (((y - row + N // 2) % N - N // 2) / w) ** 2) * amp * rng.uniform(0.3, 1)
        xs = (x0 + np.arange(ln)) % N
        fade = np.sin(np.linspace(0, np.pi, ln)) ** 0.5
        h[:, xs] += prof[:, None] * fade[None, :]
h -= h.mean(); h /= np.abs(h).max()
dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
s = 2.2
n = np.dstack([-dx * s, -dy * s, np.ones_like(h)])
n /= np.linalg.norm(n, axis=2, keepdims=True)
img = ((n * 0.5 + 0.5) * 255).round().astype(np.uint8)
Image.fromarray(img).save(sys.argv[1], quality=90)
