"""Room backdrop for the 3D viewer: an equirectangular JPG of a plaster-walled room with a light concrete floor and
warm window light on the back wall, seen from CAM_H above the floor at the room centre (where the product stands).
Used as model-viewer skybox-image with skybox-height = CAM_H, so the floor lies under the product and takes its shadow.
Matched to the team's Doheny renders (beige plaster wall with a diagonal sun streak, light speckled concrete floor).
Usage: python make_room.py OUT.jpg [WALL_TEX.jpg FLOOR_TEX.jpg]   env: W (width), FOOT_W/FOOT_D (m), FOOT_FILL
  public/3d/env/room_dh-201.jpg: W=3072 FOOT_W=2.13 FOOT_D=0.9;  room_dh-209.jpg: W=3072 FOOT_W=1.25 FOOT_D=0.6 FOOT_FILL=0.35
  WALL/FLOOR textures: Poly Haven beige_wall_001 and granular_concrete diffuse (CC0) when available; else procedural"""
import sys, os, numpy as np, cv2
out = sys.argv[1]
W = int(os.environ.get('W', 4096)); H = W // 2
CAM_H = 1.0                     # m above the floor
RX, RZ, RC = 3.0, 3.0, 3.2      # RX/RZ: light falloff scale; RC ceiling height
RW = 3.0                        # wall radius: a round room, so no corner lines whichever way the camera turns
rng = np.random.default_rng(5)
def load(p, size):
    im = cv2.imread(p, cv2.IMREAD_COLOR)[..., ::-1].astype(np.float32) / 255
    return cv2.resize(im, (size, size), interpolation=cv2.INTER_AREA)
def noise(n, cells, sig):
    g = rng.standard_normal((cells, cells)).astype(np.float32)
    g = cv2.resize(np.pad(g, 2, mode='wrap'), ((cells + 4) * n // cells,) * 2, interpolation=cv2.INTER_CUBIC)
    o = 2 * n // cells; g = g[o:o + n, o:o + n]
    g = cv2.GaussianBlur(g, (0, 0), sig); return (g - g.mean()) / (g.std() + 1e-6)
T = 1024
if len(sys.argv) > 3:
    wall_t, floor_t = load(sys.argv[2], T), load(sys.argv[3], T)
    # recolour to the renders: keep the photo's detail, move the mean and soften the contrast
    def recol(t, target, k):
        m = t.reshape(-1, 3).mean(0); return np.clip(target + (t - m) * k, 0, 1)
    wall_t = recol(wall_t, np.array([0.84, 0.80, 0.75]), 0.45)
    floor_t = recol(floor_t, np.array([0.82, 0.81, 0.79]), 0.55)
else:   # procedural stand-ins
    wall_t = np.array([0.84, 0.80, 0.75]) + (noise(T, 8, 40) * 0.010 + noise(T, 128, 1) * 0.008)[..., None]
    f = np.array([0.82, 0.81, 0.79]) + (noise(T, 6, 60) * 0.012 + noise(T, 256, 1) * 0.012)[..., None]
    spk = rng.random((T, T)) < 0.004; f[spk] *= rng.uniform(0.45, 0.8, (spk.sum(), 1))
    floor_t = np.clip(cv2.GaussianBlur(f.astype(np.float32), (0, 0), 0.6), 0, 1)
# rays
u = (np.arange(W) + 0.5) / W; v = 1 - (np.arange(H) + 0.5) / H
phi = (u - 0.5) * 2 * np.pi; lat = (v - 0.5) * np.pi
P, L = np.meshgrid(phi, lat)
dx, dy, dz = np.cos(L) * np.cos(P), np.sin(L), np.cos(L) * np.sin(P)     # three.js equirect, front = +Z
big = 1e9
with np.errstate(divide='ignore', invalid='ignore'):
    tf = np.where(dy < 0, -CAM_H / dy, big); tc = np.where(dy > 0, (RC - CAM_H) / dy, big)
    hr = np.sqrt(dx ** 2 + dz ** 2); tw = np.where(hr > 1e-6, RW / hr, big)
tx = np.full_like(tw, big); tz = tw
t = np.minimum.reduce([tf, tc, tw])
X, Y, Z = dx * t, CAM_H + dy * t, dz * t
img = np.zeros((H, W, 3), np.float32)
TILE_W, TILE_F = 2.0, 2.0     # metres per texture tile (wall, floor)
def samp(tex, a, b, tile):
    i = ((a / tile) % 1 * T).astype(int) % T; j = ((b / tile) % 1 * T).astype(int) % T
    return tex[j, i]
floor = t == tf; ceil = (t == tc) & ~floor; wx = (t == tx) & ~floor & ~ceil; wz = (t == tz) & ~floor & ~ceil & ~wx
img[floor] = samp(floor_t, X[floor], Z[floor], TILE_F)
img[wx] = samp(wall_t, Z[wx], Y[wx], TILE_W)
img[wz] = samp(wall_t, np.arctan2(X[wz], -Z[wz]) * RW, Y[wz], TILE_W)
img[ceil] = np.array([0.82, 0.79, 0.75])
# light: soft daylight from the window on the left-front (as the viewer's daylight.hdr), sun shapes on the back wall
shade = np.full((H, W), 0.62, np.float32)
shade[floor] = 0.70 - 0.10 * np.clip((Z[floor] + RZ) / (2 * RZ), 0, 1) * 0 + 0.06 * np.clip(-X[floor] / RX, -1, 1)
shade[wx] = np.where(X[wx] > 0, 0.66, 0.50)                    # right wall faces the window: brighter
shade[wz] = 0.62 + 0.06 * (-Z[wz] / RW) + 0.04 * (X[wz] / RW)   # brightest behind the product
shade[ceil] = 0.55
# diagonal sun streak on the back wall (the sofa render's window light): a slanted band, soft edges
back = wz & (Z < 0)
s = (X + 0.55 * (Y - 1.0))                                     # slant
band = np.exp(-((s - 1.1) / 0.55) ** 4) * np.clip((Y - 0.55) / 0.5, 0, 1) * np.clip((2.6 - Y) / 0.4, 0, 1)
band2 = np.exp(-((s - 2.2) / 0.25) ** 4) * np.clip((Y - 0.9) / 0.5, 0, 1) * np.clip((2.4 - Y) / 0.4, 0, 1)
shade[back] += (band[back] * 0.42 + band2[back] * 0.28)
# sun patch on the floor, front-left of the product
fp = np.exp(-(((X + 1.2) / 1.1) ** 2 + ((Z - 0.6) / 0.8) ** 2) ** 2)
shade[floor] += fp[floor] * 0.18
# the product's own soft shadow on the floor (model-viewer's shadow does not show on a grounded skybox): footprint
# FOOT_W x FOOT_D metres, centred, offset a little away from the window light
FW, FD = float(os.environ.get('FOOT_W', 0)), float(os.environ.get('FOOT_D', 0))
if FW > 0:
    qx = np.abs(X + 0.04) - FW / 2; qz = np.abs(Z + 0.03) - FD / 2
    dist = np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qz, 0) ** 2) + np.minimum(np.maximum(qx, qz), 0)
    sh = 0.42 * np.exp(-np.maximum(dist, 0) / 0.10) + 0.18 * np.exp(-np.maximum(dist, 0) / 0.45)
    fill = float(os.environ.get('FOOT_FILL', 1))   # how dark under the middle (1 solid base, less for an open frame)
    sh = np.where(dist < 0, 0.60 * (fill + (1 - fill) * np.exp(np.maximum(qx, qz) / 0.06)), sh)
    shade[floor] *= (1 - sh[floor])
# contact darkening where walls meet the floor and at room corners (ambient occlusion)
dwall = RW - np.sqrt(X ** 2 + Z ** 2)
ao = 1 - 0.25 * np.exp(-np.minimum(Y, np.maximum(dwall, 0)) / 0.35) 
shade *= np.clip(ao, 0.5, 1)
warm = np.where(back[..., None], np.array([1.0, 0.97, 0.92]), np.array([1.0, 0.985, 0.965]))
shade[floor] *= 1.12
col = np.clip(img * shade[..., None] * warm * 1.45, 0, 1)
cv2.imwrite(out, (col[..., ::-1] ** (1 / 1.0) * 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 88])
print('ok', out, W, H)
