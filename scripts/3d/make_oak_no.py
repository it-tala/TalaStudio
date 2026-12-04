# Natural Oak (NO) wood texture, matched to the team's Doheny renders (4 Dec 2026): python make_oak_no.py 1.6 2.0 1.6 6 SOURCE.jpg
# args: broad-figure gain, mid-grain gain, fine-grain gain, normal strength, source albedo (the old wood_NO.jpg). Writes to OUT (env, default .)
# New Natural Oak (NO) texture matched to the Doheny reference renders: warmer honey tone, more grain contrast.
import numpy as np, cv2, sys, os
OUT = os.environ.get('OUT', '.')
def gb(x, sig):
    p = int(sig * 4) + 2
    y = cv2.GaussianBlur(np.pad(x, ((p, p), (p, p)), mode='wrap'), (0, 0), sig)
    return y[p:-p, p:-p]
src = cv2.imread(sys.argv[5] if len(sys.argv) > 5 else 'wood_NO_source.jpg').astype(np.float32)
lab = cv2.cvtColor(src / 255, cv2.COLOR_BGR2LAB)  # L 0..100, a/b signed
L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
# Split grain into broad bands (figure) and fine lines (pores / late wood), boost both
broad = gb(L, 18)
fine = L - gb(L, 2.5)
mid = gb(L, 2.5) - broad
Ln = L.mean() + (broad - L.mean()) * float(sys.argv[1]) + mid * float(sys.argv[2]) + fine * float(sys.argv[3])
# Target: reference albedo, Lab (CIE) mean about L 60, a 11.5, b 28 (honey oak), darker grain gets warmer/redder
tL, ta, tb = 66.0, 10.5, 25.5
Ln = Ln - Ln.mean() + tL
dark = np.clip((tL - Ln) / 15, -1, 1)
an = ta + dark * 2.2 + (a - a.mean()) * 1.5
bn = tb + dark * 1.5 + (b - b.mean()) * 1.5
out = cv2.cvtColor(np.dstack([Ln, an, bn]).astype(np.float32), cv2.COLOR_LAB2BGR)
out = np.clip(out * 255, 0, 255).astype(np.uint8)
cv2.imwrite(OUT + '/wood_NO.jpg', out, [cv2.IMWRITE_JPEG_QUALITY, 90])
cv2.imwrite(OUT + '/wood_NO_1k.jpg', cv2.resize(out, (1024, 1024), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 90])
# Normal from the grain: dark lines are pores/grooves (lower). Fine + mid detail only, no broad bands.
h = -(mid * 0.5 + fine * 1.0) / 100.0
h = gb(h, 0.7)
s = float(sys.argv[4])
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 2 * s
gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 2 * s
n = np.dstack([-gx, gy, np.ones_like(gx)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
nrm = ((n * 0.5 + 0.5) * 255).astype(np.uint8)[..., ::-1]  # RGB->BGR for cv2
cv2.imwrite(OUT + '/wood_NO_nrm_2k.jpg', nrm, [cv2.IMWRITE_JPEG_QUALITY, 92])
cv2.imwrite(OUT + '/wood_NO_nrm.jpg', nrm, [cv2.IMWRITE_JPEG_QUALITY, 92])
cv2.imwrite(OUT + '/wood_NO_nrm_1k.jpg', cv2.resize(nrm, (1024, 1024), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 92])
o = cv2.cvtColor(out, cv2.COLOR_BGR2LAB).reshape(-1, 3).astype(float)
print('new NO cv-Lab mean', o.mean(0).round(1), 'std', o.std(0).round(1), 'rgb', out.reshape(-1,3)[:, ::-1].mean(0).round(0))
