# Upholstery linen (plain weave with slubs and melange) as a tiling 2k colour + normal, grey so a swatch tints it.
import numpy as np, cv2, os
OUT = os.environ.get('OUT', '.')
rng = np.random.default_rng(7)
N, P = 2048, 8                     # tile px, thread pitch px (8 px = about 2 mm at the sofa's 4020 px/m)
T = N // P
y, x = np.mgrid[0:N, 0:N].astype(np.float32)
def wrapnoise(shape_cells, sig, n=N):
    g = rng.standard_normal(shape_cells).astype(np.float32)
    g = cv2.resize(g, (n, n), interpolation=cv2.INTER_CUBIC) if g.shape != (n, n) else g
    p = int(sig * 3) + 2
    g = cv2.GaussianBlur(np.pad(g, p, mode='wrap'), (0, 0), sig)[p:-p, p:-p]
    return g / (g.std() + 1e-6)
# per-thread thickness / tone (slubs = along-thread variation, long and occasional)
warp_id = (x // P).astype(int) % T; weft_id = (y // P).astype(int) % T
def slubs(n_threads, along):          # [thread, position] -> variation, tiling along the thread
    a = rng.standard_normal((n_threads, along)).astype(np.float32)
    a = np.pad(a, ((0, 0), (8, 8)), mode='wrap')
    a = cv2.GaussianBlur(a, (0, 0), sigmaX=4, sigmaY=0.01)[:, 8:-8]
    a = a / a.std()
    return np.where(a > 1.6, (a - 1.6) * 0.9, 0) + a * 0.10   # occasional thick stretches
sw = slubs(T, 128); sf = slubs(T, 128)
pos_w = (y / N * 128).astype(int) % 128; pos_f = (x / N * 128).astype(int) % 128
warp_var = sw[warp_id, pos_w]; weft_var = sf[weft_id, pos_f]
tone_w = rng.normal(0, 1, T)[warp_id]; tone_f = rng.normal(0, 1, T)[weft_id]
# thread cross-profiles (0 at edges, 1 in middle), thicker where slubbed
u = (x % P) / P; v = (y % P) / P
prof_w = np.clip(np.cos((u - 0.5) * np.pi * (1.0 - 0.18 * np.clip(warp_var, 0, 1.5))), 0, 1) ** 0.7
prof_f = np.clip(np.cos((v - 0.5) * np.pi * (1.0 - 0.18 * np.clip(weft_var, 0, 1.5))), 0, 1) ** 0.7
over = ((warp_id + weft_id) % 2 == 0)       # warp on top in a checker (plain weave)
# along-thread bulge: a thread rises over the crossing and dips under the next
bulge_w = 0.5 + 0.5 * np.cos((v - 0.5) * 2 * np.pi * 0.5)
bulge_f = 0.5 + 0.5 * np.cos((u - 0.5) * 2 * np.pi * 0.5)
hw = prof_w * (0.55 + 0.45 * bulge_w) * np.where(over, 1.0, 0.55)
hf = prof_f * (0.55 + 0.45 * bulge_f) * np.where(over, 0.55, 1.0)
height = np.maximum(hw, hf) + 0.12 * (warp_var * prof_w + weft_var * prof_f)
top_is_warp = hw >= hf
# colour: melange threads, gaps darker, soft mottling
tone = np.where(top_is_warp, tone_w * 0.025 + warp_var * 0.03, tone_f * 0.025 + weft_var * 0.03)
mott = wrapnoise((32, 32), 6) * 0.015
fibre = wrapnoise((N, N), 0.6) * 0.03
raw = tone + mott + fibre - (1 - np.maximum(prof_w, prof_f)) * 0.13
raw = (raw - raw.mean()) / raw.std()
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
STD = 15 / 255
off = 0.90
for _ in range(30):
    col = np.clip(off + raw * STD, 0, 1)
    off += (0.792 - lin(col).mean()) * 0.5
print('mean linear', lin(col).mean().round(3), 'sRGB mean/std', (col.mean()*255).round(1), (col.std()*255).round(1))
c8 = (col * 255).astype(np.uint8)
cv2.imwrite(OUT + '/weave_col_2k.jpg', c8, [cv2.IMWRITE_JPEG_QUALITY, 90])
cv2.imwrite(OUT + '/weave_col_1k.jpg', cv2.resize(c8, (1024, 1024), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 90])
h = cv2.GaussianBlur(height.astype(np.float32), (0, 0), 0.6)
s = 1.6
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * s; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * s
n = np.dstack([-gx, gy, np.ones_like(gx)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
nrm = ((n * 0.5 + 0.5) * 255).astype(np.uint8)[..., ::-1]
cv2.imwrite(OUT + '/weave_nrm_2k.jpg', nrm, [cv2.IMWRITE_JPEG_QUALITY, 92])
cv2.imwrite(OUT + '/weave_nrm_1k.jpg', cv2.resize(nrm, (1024, 1024), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 92])
