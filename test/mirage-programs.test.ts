import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { buildGate } from '../src/world/mirage/arrivo.ts';
import { mirageAssets } from '../src/world/mirage/assets.ts';
import { buildCountdown } from '../src/world/mirage/countdown.ts';
import { buildLaunchSigns } from '../src/world/mirage/festa-signs.ts';
import { FAMILIES } from '../src/world/mirage/finish-kin.ts';
import { missingKin } from '../src/world/mirage/finish.ts';
import { buildFleet, FLEET } from '../src/world/mirage/fleet.ts';
import type { LandmarkSite } from '../src/world/mirage/landmarks.ts';
import { buildMonorail } from '../src/world/mirage/monorail.ts';
import { buildNightMarks } from '../src/world/mirage/night-marks.ts';
import { BAKE_WORLD } from '../tools/mirage-plan.ts';

const MOST_PICTURES = 16, LIGHT_PICTURES = 3, OWN_NAME = /^[ut][A-Z]/;

interface Skin {
  readonly family: string;
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
}

const hull = new THREE.BoxGeometry(), boat = new THREE.Mesh(hull, new THREE.MeshStandardMaterial());
hull.setAttribute('_shade', new THREE.Float32BufferAttribute(new Float32Array(hull.getAttribute('position').count * 4), 4));
boat.name = FLEET.part;
mirageAssets().boat.root.add(boat);

const { root, track, shared } = BAKE_WORLD, site = { track, shared, stage: {} } as unknown as LandmarkSite;
const world = [root, buildMonorail(track, shared).group, ...[buildCountdown, buildLaunchSigns, buildNightMarks, buildFleet, buildGate].map((make) => make(site).group)], skins: Skin[] = [];
for (const group of world) group.traverse((mesh) => {
  if (!(mesh instanceof THREE.Mesh)) return;
  for (const material of [mesh.material].flat()) {
    const [, family] = material instanceof THREE.MeshStandardMaterial ? /^mirage-([a-z]+)-\d+/.exec(material.customProgramCacheKey()) ?? [] : [];
    if (family) skins.push({ family, mesh, material });
  }
});

const kinOf = (name: string): Skin[] => skins.filter(({ family }) => family === name);

const settingsOf = ({ mesh, material: { map, normalMap, roughnessMap, metalnessMap, aoMap, emissiveMap, bumpMap, side, transparent, alphaTest, alphaToCoverage, vertexColors, flatShading, fog, forceSinglePass } }: Skin): string => JSON.stringify([
  [map, normalMap, roughnessMap, metalnessMap, aoMap, emissiveMap, bumpMap].map((picture) => picture !== null), side, transparent, forceSinglePass && transparent, alphaTest > 0, alphaToCoverage, vertexColors, flatShading, fog,
  mesh instanceof THREE.InstancedMesh, mesh instanceof THREE.InstancedMesh && mesh.instanceColor !== null,
]);

interface Source {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

function sourceOf(material: THREE.MeshStandardMaterial): Source {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, source: Source = { uniforms: { ...THREE.ShaderLib.physical.uniforms }, vertexShader, fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [source, null]);
  return source;
}

const KIND_IF = /if \(uKind == [^)]*\) \{/g, MADE = /\b(?:float|int|bool|[bi]?vec[234]|mat[234]|[A-Z][a-z]\w*)\s+([a-z]\w*)\s*(?==|;|,)/g;

function parts(main: string): { readonly shared: string; readonly blocks: readonly string[] } {
  const blocks: string[] = [];
  let shared = '', last = 0;
  for (const found of main.matchAll(KIND_IF)) {
    const from = found.index + found[0].length;
    let at = from;
    for (let deep = 1; deep > 0 && at < main.length; at++) deep += main[at] === '{' ? 1 : main[at] === '}' ? -1 : 0;
    blocks.push(main.slice(from, at - 1));
    shared += main.slice(last, found.index);
    last = at;
  }
  return { shared: shared + main.slice(last), blocks };
}

function made(text: string): Set<string> {
  const names = new Set<string>();
  for (const found of text.matchAll(MADE)) {
    let deep = 0, name = found[1] ?? '';
    for (const letter of `${text.slice(found.index + found[0].length)};`) {
      if (deep === 0 && (letter === ',' || letter === ';')) {
        names.add(/^\s*(\w+)/.exec(name)?.[1] ?? '');
        name = '';
        if (letter === ';') break;
        continue;
      }
      deep += '(['.includes(letter) ? 1 : ')]'.includes(letter) ? -1 : 0;
      if (deep < 0) break;
      name += letter;
    }
  }
  return names;
}

function strays(text: string): string[] {
  const start = text.indexOf('void main()'), { shared, blocks } = parts(text.slice(start)), everywhere = new Set([...made(text.slice(0, start)), ...made(shared)]);
  return blocks.flatMap((block, i) => [...made(block)].filter((name) => !everywhere.has(name)).flatMap((name) => [shared, ...blocks.filter((_, k) => k !== i)].filter((other) => new RegExp(`(?<![.\\w])${name}\\b`).test(other) && !made(other).has(name)).map(() => name)));
}

const declared = (text: string, kind: string): string[] => [...text.matchAll(new RegExp(`^\\s*uniform\\s+(?:(?:highp|mediump|lowp)\\s+)?${kind}\\s+([^;]+);`, 'gm'))].flatMap(([, names = '']) => names.split(',').map((name) => name.replace(/\[.*/, '').trim())).filter((name) => OWN_NAME.test(name));

test('every family of finishes is whole once the world is built', () => {
  assert.deepEqual(missingKin(), []);
  assert.deepEqual([...new Set(skins.map(({ family }) => family))].sort(), Object.keys(FAMILIES).sort());
});

test('a family is one program: the same key and the same settings for every mesh in it', () => {
  for (const name of Object.keys(FAMILIES)) {
    const kin = kinOf(name);
    assert.deepEqual([...new Set(kin.map(({ material }) => material.customProgramCacheKey()))].length, 1, `${name} ${[...new Set(kin.map(({ material }) => `${material.name} ${material.customProgramCacheKey()}`))].join(', ')}`);
    assert.equal(new Set(kin.map(settingsOf)).size, 1, `${name} ${[...new Set(kin.map((skin) => `${skin.material.name} ${settingsOf(skin)}`))].join(', ')}`);
  }
});

test('no mesh of a family carries a list too short for what it draws, because the shared text may read it', () => {
  for (const { family, mesh, material } of skins) for (const [name, list] of Object.entries(mesh.geometry.attributes)) {
    const needed = list instanceof THREE.InstancedBufferAttribute ? (mesh instanceof THREE.InstancedMesh ? mesh.instanceMatrix.count : 1) : mesh.geometry.getAttribute('position').count;
    assert.ok(list.count >= needed, `${family} ${material.name} ${mesh.name}: ${name} holds ${list.count} of ${needed}`);
  }
});

test('what one kin works out for itself is never read outside its own part of the text', () => {
  const lone = 'void main() {\nfloat all = 1.0;\nif (uKind == 0) {\nfloat own = 2.0, next = f(1.0, 2.0);\n}\n';
  assert.deepEqual(strays(`${lone}all = own;\n}`), ['own']);
  assert.deepEqual(strays(`${lone}if (uKind == 1) {\nall = next;\n}\n}`), ['next']);
  assert.deepEqual(strays(`${lone}if (uKind == 1) {\nfloat own = all;\nall = own;\n}\n}`), []);
  for (const name of Object.keys(FAMILIES)) for (const material of new Set(kinOf(name).map((skin) => skin.material))) {
    const { vertexShader, fragmentShader } = sourceOf(material);
    for (const text of [vertexShader, fragmentShader]) assert.deepEqual(strays(text), [], `${name} ${material.name}`);
  }
});

test('every finish of a family writes the same text and brings everything the text reads', () => {
  for (const name of Object.keys(FAMILIES)) {
    const texts = new Set<string>(), kinds = new Set<unknown>();
    for (const material of new Set(kinOf(name).map((skin) => skin.material))) {
      const { map, normalMap, roughnessMap, metalnessMap, aoMap } = material, { uniforms, vertexShader, fragmentShader } = sourceOf(material), text = `${vertexShader}\n${fragmentShader}`;
      texts.add(text);
      kinds.add(uniforms.uKind?.value);
      assert.deepEqual(declared(text, '\\w+').filter((uniform) => !(uniform in uniforms)), [], `${name} ${material.name}`);
      assert.ok(new Set(declared(text, 'sampler\\w+')).size + [map, normalMap, roughnessMap, metalnessMap, aoMap].filter(Boolean).length + LIGHT_PICTURES <= MOST_PICTURES, `${name} reads too many pictures`);
    }
    assert.equal(texts.size, 1, name);
    assert.deepEqual([...kinds].sort(), Array.from({ length: FAMILIES[name as keyof typeof FAMILIES] }, (_, i) => i), name);
  }
});
