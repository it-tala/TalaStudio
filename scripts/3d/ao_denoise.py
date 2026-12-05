# Median filter for a baked AO map (noise out, island edges kept), floored at AO_FLOOR so no contact shade goes deep
# (a square dark patch showed where the Palisades bottom panel meets the stiles). ao_denoise.py in out.jpg
import sys
from PIL import Image, ImageFilter
im = Image.open(sys.argv[1]).convert('L')
AO_FLOOR = 128
im = im.filter(ImageFilter.MedianFilter(7)).filter(ImageFilter.MedianFilter(5))
im = im.point(lambda v: max(v, AO_FLOOR))
im.save(sys.argv[2], quality=92)
