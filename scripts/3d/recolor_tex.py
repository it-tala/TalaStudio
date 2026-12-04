# Recolour a woven texture (rattan, cord) to the colour of the item photo: keeps the weave's light/dark pattern
# (linear luminance / its mean) and multiplies it by the target mean colour. recolor_tex.py in.jpg out.jpg '#rrggbb'
import sys
import numpy as np
from PIL import Image
src, out, hexc = sys.argv[1], sys.argv[2], sys.argv[3]
a = np.asarray(Image.open(src).convert('RGB')).astype(np.float64) / 255
lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
lum = lin @ np.array([0.2126, 0.7152, 0.0722])
t = np.array([int(hexc[i:i + 2], 16) / 255 for i in (1, 3, 5)])
t = np.where(t <= 0.04045, t / 12.92, ((t + 0.055) / 1.055) ** 2.4)
res = np.clip((lum / lum.mean())[..., None] * t, 0, 1)
s = np.where(res <= 0.0031308, 12.92 * res, 1.055 * res ** (1 / 2.4) - 0.055)
Image.fromarray((s * 255).round().astype(np.uint8)).save(out, quality=90)
