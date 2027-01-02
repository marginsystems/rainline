import * as THREE from 'three';
import { loadLandmark, shapeOf } from '../mirage/landmark-skin.ts';
import { basisAt, disposeGroup, freshBasis, freshLight, mirrored, type Realm, type RealmTools } from './realm.ts';
import { ARCH, buildArch, loadStones } from './sea-arch.ts';
import { createSeaBed } from './sea-bed.ts';
import { buildSchool, FISH } from './sea-fish.ts';
import { buildBubbles, buildSnow, buildWash } from './sea-drift.ts';
import { buildGardens } from './sea-gardens.ts';
import { buildGround } from './sea-ground.ts';
import { createPacer } from './sea-grid.ts';
import { buildKelp } from './sea-kelp.ts';
import { lightTheSea, paintSky, SEA_SKIES } from './sea-light.ts';
import { nearby } from './sea-near.ts';
import { clearHull, projectOnHull } from './sea-optics.ts';
import { buildPlumes, PLUME } from './sea-plumes.ts';
import { buildShafts } from './sea-shafts.ts';
import { buildBoulders, buildPosts, buildRails } from './sea-street.ts';
import { buildSurface } from './sea-surface.ts';
import { buildHouses, buildWreck } from './sea-town.ts';
import { buildTrench } from './sea-trench.ts';
import { buildTurtle } from './sea-turtle.ts';
import { buildVents } from './sea-vents.ts';
import { buildDome, loadSea } from './sea-water.ts';
import { buildWhales } from './sea-whale.ts';
import type { Glow, VoyageUniforms } from './voyage-light.ts';
import { SEA_LOOK } from './voyage-looks.ts';

const REACH = { from: 120, to: 440 } as const;

function showVents({ uGlowAt, uGlowColour }: VoyageUniforms, glows: readonly Glow[]): void {
  uGlowAt.value.forEach((at, i) => {
    const glow = glows[i], colour = uGlowColour.value[i];
    if (glow) at.set(glow.at.x, glow.at.y, glow.at.z, glow.reach);
    colour?.set(glow?.colour.r ?? 0, glow?.colour.g ?? 0, glow?.colour.b ?? 0);
  });
}

export async function* buildSea(tools: RealmTools): AsyncGenerator<void, Realm> {
  const group = new THREE.Group(), basis = freshBasis(), light = freshLight(SEA_LOOK), pacer = createPacer(), overlays: THREE.Object3D[] = [], textures: THREE.Texture[] = [];
  let failed = false;
  const picture: RealmTools['picture'] = async (url, options) => {
    const texture = await tools.picture(url, options);
    if (failed) texture.dispose();
    else textures.push(texture);
    return texture;
  };
  const kit = { ...tools, picture };
  try {
    light.from = tools.environment(paintSky(SEA_SKIES.reef));
    yield;
    light.to = tools.environment(paintSky(SEA_SKIES.deep));
    yield;
    const bed = createSeaBed(tools.path);
    const [sea, stones, boat, wall, wallBump, archColour, archBump, reef, reefBump, layer, layerBump, puffLight, puffShade, photo, growth, brain, cups] = await Promise.all([
      loadSea(kit),
      loadStones(),
      loadLandmark('fishing-boat', []),
      picture('mirage/roadside/wall-colour.webp', { colour: true, anisotropy: 8 }),
      picture('mirage/roadside/wall-normal.webp'),
      picture(ARCH.colour, { colour: true, tiles: false, anisotropy: 8 }),
      picture(ARCH.bump, { tiles: false }),
      picture('voyage/sea/reef-colour.webp', { colour: true, anisotropy: 8 }),
      picture('voyage/sea/reef-normal.webp', { anisotropy: 8 }),
      picture('voyage/sea/layer-colour.webp', { colour: true }),
      picture('voyage/sea/layer-normal.webp'),
      picture(PLUME.pictures[0], { tiles: false }),
      picture(PLUME.pictures[1], { tiles: false }),
      picture(FISH.lyretail, { colour: true, tiles: false, anisotropy: 16 }),
      picture('voyage/sea/growth.webp', { colour: true, tiles: false, anisotropy: 8 }),
      picture('voyage/sea/brain.webp'),
      picture('voyage/sea/cups.webp'),
    ]);
    yield;
    pacer.rest();
    const pictures = { reef, reefBump, layer, layerBump, wall, wallBump }, dome = buildDome(sea);
    group.add(mirrored(dome.mesh));
    overlays.push(dome.mesh);
    const ground = mirrored(yield* buildGround(kit, sea, bed, pictures, pacer));
    yield;
    pacer.rest();
    const trench = mirrored(yield* buildTrench(kit, sea, bed, pictures, pacer));
    yield;
    pacer.rest();
    const vents = yield* buildVents(tools, sea, bed, pictures, pacer);
    yield;
    const plumes = buildPlumes(sea, vents.vents, puffLight, puffShade);
    yield;
    pacer.rest();
    const snow = buildSnow(sea), wash = buildWash(sea), bubbles = yield* buildBubbles(tools, sea, pacer), surface = buildSurface(tools, sea), shafts = buildShafts(tools, sea);
    yield;
    pacer.rest();
    const town = yield* buildHouses(sea, bed, pictures, pacer);
    yield;
    pacer.rest();
    const arch = yield* buildArch(sea, bed, pictures, stones, { colour: archColour, bump: archBump }, pacer);
    yield;
    pacer.rest();
    const wreck = yield* buildWreck(sea, bed, pictures, shapeOf(boat, 'Boat'), pacer);
    yield;
    const posts = buildPosts(sea, bed, pictures), rails = buildRails(sea, bed, pictures);
    yield;
    const boulders = yield* buildBoulders(sea, bed, pictures);
    yield;
    const kelp = yield* buildKelp(sea, bed);
    yield;
    pacer.rest();
    const whales = yield* buildWhales(tools, sea, cups, pacer);
    yield;
    const schools = [buildSchool(tools, sea, 'sunrise', photo), buildSchool(tools, sea, 'stripes'), buildSchool(tools, sea, 'ball'), buildSchool(tools, sea, 'sunset', photo, whales.mesh)];
    yield;
    const turtle = yield* buildTurtle(tools, sea, pacer);
    yield;
    pacer.rest();
    const gardens = yield* buildGardens(sea, bed, { ...pictures, growth, brain, cups }, town.anchors, (v) => basisAt(tools.path, v, 'down', basis).point.y, pacer);
    group.add(ground, trench, vents.group, town.group, arch, wreck, posts, rails, boulders, gardens.solid);
    for (const part of [kelp, whales.mesh, whales.breath, turtle.mesh, gardens.thin, plumes, snow.mesh, wash.mesh, bubbles.mesh, surface.mesh, shafts.mesh, ...schools.map(({ mesh }) => mesh)]) {
      group.add(part);
      overlays.push(part);
    }
    yield;
    const heading = basisAt(tools.path, REACH.to, 'down', basis).point.clone().sub(basisAt(tools.path, REACH.from, 'down', basis).point).setY(0).normalize(), near = yield* nearby([ground, trench, vents.group, town.group, arch, wreck, posts, rails, boulders, kelp, gardens.solid, gardens.thin], heading, pacer);
    yield;
    lightTheSea(0, light, sea.water);
    return {
      group, light, overlays,
      update({ v, eye, speed, dt, kit }) {
        lightTheSea(v, light, sea.water);
        projectOnHull(sea.water.tCaustics.value, sea.voyage.uVoyageTime.value, sea.water.uCaustic.value);
        dome.follow(eye);
        near.update(eye, sea.water.uWaterThick.value);
        whales.update(v);
        turtle.update(v);
        snow.update(v, speed);
        wash.update(v, speed, dt, kit);
        bubbles.update(v, speed);
        surface.update(v);
        shafts.update(v);
        plumes.visible = v > PLUME.shown;
        showVents(sea.voyage, v > PLUME.shown ? vents.glows : []);
        for (const school of schools) school.update(v);
      },
      dispose() {
        clearHull(sea.water.tCaustics.value);
        disposeGroup(group, textures);
      },
    };
  } catch (error) {
    failed = true;
    for (const texture of textures) texture.dispose();
    throw error;
  }
}
