# Smooth cotton for duvets and sheets: our linen weave with its pattern at SATEEN_CONTRAST of the original, brought to
# a near-white mean, so bedding reads as plain white cotton like the photos (Doheny beds, user 5 Dec 2026), not linen.
import sys
import numpy as np
from PIL import Image
SATEEN_CONTRAST = 0.12
src, out = sys.argv[1], sys.argv[2]
a = np.asarray(Image.open(src).convert('L')).astype(np.float64) / 255
a = (a - a.mean()) * SATEEN_CONTRAST + 0.93
Image.fromarray((np.clip(a, 0, 1) * 255).round().astype(np.uint8)).convert('RGB').save(out, quality=90)
