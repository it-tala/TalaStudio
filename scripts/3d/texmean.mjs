import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'node:fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const [f, name] = process.argv.slice(2);
const doc = await io.read(f);
const m = doc.getRoot().listMaterials().find((x) => x.getName() === name);
const t = m.getBaseColorTexture(); fs.writeFileSync(`/tmp/gt/${name}.${t.getMimeType().split('/')[1]}`, t.getImage()); console.log(t.getMimeType(), t.getSize());
