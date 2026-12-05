# Median filter for a baked AO map (noise out, island edges kept). ao_denoise.py in out.jpg
import sys
from PIL import Image, ImageFilter
im = Image.open(sys.argv[1]).convert('L')
im = im.filter(ImageFilter.MedianFilter(7)).filter(ImageFilter.MedianFilter(5))
im.save(sys.argv[2], quality=92)
