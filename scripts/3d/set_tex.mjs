// Swap a material's base colour texture image: node set_tex.mjs <glb> <material> <image.jpg>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'node:fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const [file, name, img] = process.argv.slice(2);
const doc = await io.read(file);
const m = doc.getRoot().listMaterials().find((x) => x.getName() === name);
m.getBaseColorTexture().setImage(new Uint8Array(fs.readFileSync(img))).setMimeType('image/jpeg');
await io.write(file, doc);
console.log(file.split('/').pop(), name, 'texture replaced');
