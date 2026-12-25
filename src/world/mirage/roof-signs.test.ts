import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { GLYPHS, MARK_KIND, wordWidth } from './mark-shapes.ts';
import { raiseRoofSigns, ROOF_SIGNS, SCAFFOLD, SIGN_COLOURS, signFrame } from './roof-signs.ts';
import { Solid, type Triple } from './solid.ts';
import { TOWER } from './tower.ts';

const track = buildTrack(MIRAGE_COAST), { walls } = planCity(track), READ = { from: 700, to: 1330, near: 60, far: 240, facing: 0.5 } as const;
const cornerOf = ({ positions }: Solid, i: number): Triple => [positions[i * 3] ?? 0, positions[i * 3 + 1] ?? 0, positions[i * 3 + 2] ?? 0];
const roofs = Array.from({ length: walls.count / 3 }, (_, i) => i * 3).filter((i) => TOWER.roof.every((part, k) => Math.abs((walls.colours[i * 3 + k] ?? 0) - part) < 1e-6)).map((i) => [cornerOf(walls, i), cornerOf(walls, i + 1), cornerOf(walls, i + 2)] as const);

function onRoof(x: number, z: number, y: number): boolean {
  return roofs.some((corners) => {
    if (Math.abs(corners[0][1] - y) > 0.02) return false;
    const turns = corners.map(([ax, , az], i) => {
      const [bx, , bz] = corners[(i + 1) % 3] ?? corners[0];
      return (bx - ax) * (z - az) - (bz - az) * (x - ax);
    });
    return turns.every((turn) => turn >= -1e-6) || turns.every((turn) => turn <= 1e-6);
  });
}

test('every sign has all its letters, fits its roof and stands on it with both ends', () => {
  for (const sign of ROOF_SIGNS) {
    const { stand, wide } = signFrame(new Solid(), sign), long = wordWidth(sign.word, SCAFFOLD.gap) * sign.tall;
    assert.ok([...sign.word].every((letter) => GLYPHS[letter]), sign.word);
    assert.ok(long < wide - 0.6, `${sign.word} is ${long.toFixed(1)} m on ${wide.toFixed(1)} m`);
    for (const share of [-0.5, 0, 0.5]) for (const back of [SCAFFOLD.inset, SCAFFOLD.inset + SCAFFOLD.brace + SCAFFOLD.deep]) {
      const [x, z] = stand.at(share * long, -back);
      assert.ok(onRoof(x, z, sign.roof), `${sign.word} at ${share} stands on nothing`);
    }
  }
});

test('the letters face the road and can be read from it', () => {
  for (const sign of ROOF_SIGNS) {
    const { key, stand } = signFrame(new Solid(), sign), [x, z] = stand.at(0, 0);
    let read = 0;
    for (let station: number = READ.from; station < READ.to; station += 10) {
      const eye = sampleAt(track, station), far = Math.hypot(eye.x - x, eye.z - z), facing = ((eye.x - x) * key[0] + (eye.z - z) * key[1]) / far;
      if (far > READ.near && far < READ.far && facing > READ.facing) read++;
    }
    assert.ok(read >= 8, `${sign.word} is read from ${read} places`);
  }
});

test('only the faces glow at full strength, and no sign is purple or pink', () => {
  const solid = new Solid();
  raiseRoofSigns(solid, ROOF_SIGNS.slice(0, 1));
  const { key } = signFrame(new Solid(), ROOF_SIGNS[0] ?? { right: [0, 0], left: [1, 0] });
  for (let i = 0; i < solid.count; i++) {
    const kind = solid.tags[i * 4 + 2], glow = solid.tags[i * 4 + 1] ?? 0, facing = (solid.normals[i * 3] ?? 0) * key[0] + (solid.normals[i * 3 + 2] ?? 0) * key[1];
    if (kind === MARK_KIND.sign) assert.equal(glow > 0.5, facing > 0.99);
    else assert.ok(kind === MARK_KIND.iron && glow === 0);
  }
  for (const [name, [red, green, blue]] of Object.entries(SIGN_COLOURS)) assert.ok(green >= Math.min(red, blue) && Math.max(red, green, blue) < 0.6, name);
});
