# Hammered "water" glass normal (GL-WATER-5): dense dimpled cells with sharp crests, tiling, 1 tile = 16 cm on DH-209
import numpy as np, cv2, os
OUT = os.environ.get('OUT', '.')
rng = np.random.default_rng(3); N = 1024; C = 11
pts = (np.stack(np.meshgrid(np.arange(C), np.arange(C)), -1).reshape(-1, 2) + rng.uniform(0.1, 0.9, (C * C, 2))) / C
pts = np.concatenate([pts + [dx, dy] for dx in (-1, 0, 1) for dy in (-1, 0, 1)])  # wrap
ys, xs = np.mgrid[0:N, 0:N] / N
d1 = np.full((N, N), 9.0); d2 = np.full((N, N), 9.0)
for p in pts:
    dd = (xs - p[0]) ** 2 + (ys - p[1]) ** 2
    m = dd < d1; d2 = np.where(m, d1, np.minimum(d2, dd)); d1 = np.where(m, dd, d1)
r = np.sqrt(d1) * C              # 0 in a cell centre, about 0.5-0.7 at the crest
h = -(1 - np.clip(r / 0.75, 0, 1) ** 2) * 0.6 + np.clip((np.sqrt(d2) - np.sqrt(d1)) * C, 0, 0.25) * 0.4
h = h + 0.04 * cv2.GaussianBlur(rng.standard_normal((N, N)).astype(np.float32), (0, 0), 6)
h = cv2.GaussianBlur(h.astype(np.float32), (0, 0), 2.2)
s = 26.0
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * s; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * s
n = np.dstack([-gx, gy, np.ones_like(gx)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
cv2.imwrite(OUT + '/glass_hammered_nrm.jpg', ((n * 0.5 + 0.5) * 255).astype(np.uint8)[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 92])
print('ok')
