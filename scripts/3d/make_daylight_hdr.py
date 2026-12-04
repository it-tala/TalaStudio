"""Warm daylight studio for the 3D viewer (no Blender needed): an equirectangular Radiance .hdr, written with numpy.
Like the team's product renders (Doheny sofa / coffee table): a soft warm 'window' key from front-left and high, a
small brighter sun patch inside it for crisper shading, a weak cool fill on the right, a soft top, a warm beige room
(plaster walls, light floor) for bounce. Model front = +Z (glTF), azimuth in degrees from the front, + to the right (+X).
Usage: python make_daylight_hdr.py OUT.hdr [WIDTH]   (public/3d/env/daylight.hdr = WIDTH 512)  (env KEY, FILL, ROOM, SUN scale the parts)"""
import sys, os, numpy as np
out = sys.argv[1]; W = int(sys.argv[2]) if len(sys.argv) > 2 else 1024; H = W // 2
E = lambda k, d: float(os.environ.get(k, d))
# three.js equirect: u = atan2(z, x) / 2pi + 0.5, v = asin(y) / pi + 0.5, first row = up
u = (np.arange(W) + 0.5) / W; v = 1 - (np.arange(H) + 0.5) / H
phi = (u - 0.5) * 2 * np.pi; lat = (v - 0.5) * np.pi
P, L = np.meshgrid(phi, lat)
d = np.stack([np.cos(L) * np.cos(P), np.sin(L), np.cos(L) * np.sin(P)], -1)  # x, y, z
def dirv(az, el):
    a, e = np.radians(az), np.radians(el)
    return np.array([np.cos(e) * np.sin(a), np.sin(e), np.cos(e) * np.cos(a)])
def soft(az, el, radius, edge):  # angular disc with a smooth edge, degrees
    ang = np.degrees(np.arccos(np.clip(d @ dirv(az, el), -1, 1)))
    t = np.clip((radius + edge - ang) / (2 * edge), 0, 1)
    return t * t * (3 - 2 * t)
def rect(az, el, w, h, edge):  # a rectangle in azimuth/elevation (a window), soft edges
    azp = np.degrees(np.arctan2(d[..., 0], d[..., 2])); elp = np.degrees(np.arcsin(np.clip(d[..., 1], -1, 1)))
    da = (azp - az + 180) % 360 - 180; de = elp - el
    s = lambda x, half: np.clip((half + edge - np.abs(x)) / (2 * edge), 0, 1)
    a, b = s(da, w / 2), s(de, h / 2)
    return (a * a * (3 - 2 * a)) * (b * b * (3 - 2 * b))
y = d[..., 1]
R = E('ROOM', 1.0)
wall = np.array([0.80, 0.76, 0.70]) * 0.16 * R          # warm plaster
floor = np.array([0.72, 0.70, 0.67]) * 0.20 * R         # light concrete, lit by the window
ceil = np.array([0.78, 0.74, 0.68]) * 0.12 * R
img = np.where(y[..., None] > 0.55, ceil, np.where(y[..., None] < -0.05, floor, wall))
blend = np.clip((y + 0.05) / 0.1, 0, 1)[..., None]       # soft floor/wall line
img = floor * (1 - blend) + img * blend
# warm floor patch where the window light lands (front-left, low), more bounce on that side
img = img + rect(-40, -35, 60, 30, 18)[..., None] * np.array([1.0, 0.93, 0.84]) * 0.35 * R
K = E('KEY', 1.0)
img = img + rect(-50, 32, 46, 40, 10)[..., None] * np.array([1.0, 0.95, 0.88]) * 5.5 * K   # the window
img = img + soft(-48, 38, 5, 3)[..., None] * np.array([1.0, 0.93, 0.82]) * 60 * E('SUN', 1.0) * K  # sun patch
F = E('FILL', 1.0)
img = img + rect(70, 12, 50, 34, 16)[..., None] * np.array([0.86, 0.90, 1.0]) * 0.9 * F    # fill, right, cool
img = img + soft(0, 85, 28, 14)[..., None] * np.array([1.0, 0.97, 0.92]) * 1.0 * F          # top
img = img + rect(-150, 25, 50, 34, 14)[..., None] * np.array([1.0, 0.96, 0.90]) * 1.6 * F   # back light, back-left: the turn goes front -> left -> back
img = img + rect(-10, 18, 60, 30, 20)[..., None] * np.array([1.0, 0.97, 0.93]) * 1.1 * F   # front fill (camera side), soft
img = img.astype(np.float32)
# Radiance RGBE, flat (uncompressed) scanlines: three.js RGBELoader reads these
m = img.max(-1); e = np.zeros_like(m, dtype=np.int32); mant = np.zeros_like(m)
nz = m > 1e-32
mant[nz], e[nz] = np.frexp(m[nz])
sc = np.where(nz, mant * 256.0 / np.where(nz, m, 1), 0)
rgbe = np.zeros(img.shape[:2] + (4,), np.uint8)
rgbe[..., :3] = np.clip(img * sc[..., None], 0, 255).astype(np.uint8)
rgbe[..., 3] = np.where(nz, e + 128, 0).astype(np.uint8)
with open(out, 'wb') as f:
    f.write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n' + f'-Y {H} +X {W}\n'.encode())
    f.write(rgbe.tobytes())
print('ok', out, W, H, 'max', img.max().round(1), 'mean', img.mean().round(3))
