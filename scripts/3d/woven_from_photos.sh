#!/bin/bash
# Woven parts recoloured to the item photos (4 Dec 2026): the shared rattan/cord textures read olive and dark next to
# the light natural weaves in the photos. Target = the texture mean that renders as the photo's colour in our studio.
# Run with GT = a folder holding @gltf-transform/core + extensions (texmean.mjs extracts the current texture).
set -e
HERE=$(cd "$(dirname "$0")" && pwd); M=$HERE/../../public/3d/models; GT=${GT:-/tmp/gt}; T=$(mktemp -d)
one() { # glb material target
  node $GT/texmean.mjs $M/$1 $2 >/dev/null && mv $GT/$2.jpeg $T/in.jpg
  python3 -I $HERE/recolor_tex.py $T/in.jpg $T/out.jpg "$3"
  cp $HERE/set_tex.mjs $GT/ && node $GT/set_tex.mjs $M/$1 $2 $T/out.jpg
}
one bw-316.glb TS_RATTAN '#c8a98b' # Beechwood dining chair: natural paper-cord seat
one bw-319.glb TS_RATTAN '#bc9c75' # Beechwood buffet: light cane doors
one za-316.glb TS_CORD '#b89c8d'   # Zuma dining chair: grey-taupe woven back
