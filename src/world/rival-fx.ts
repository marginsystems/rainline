import * as THREE from 'three';
import { clamp, damp, lerp, mod, smoothstep } from '../../sim/math.ts';
import type { RoadHit } from '../../sim/mirage/road-contacts.ts';
import { steamOf } from '../../sim/mirage/rival-harm.ts';
import { LOOSE } from '../../sim/mirage/rival-loose.ts';
import { footingOf } from '../../sim/mirage/rival-way.ts';
import type { Rival } from '../../sim/mirage/rivals.ts';
import type { Ways } from '../../sim/mirage/sky-way.ts';
import { tunnelShelter } from '../../sim/mirage/world.ts';
import type { Track } from '../../sim/track.ts';
import { wheelSurface } from '../../sim/track-surface.ts';
import { PARTICLE, Particles } from '../fx/particles.ts';
import { SKID_WHEELS, type SkidMarks } from '../fx/skid-marks.ts';
import { rearSmoke, TYRE_SMOKE, type TyreSmoke } from '../fx/tyre-smoke.ts';
import { VAPOUR, VAPOUR_TILE } from '../fx/vehicle-vapour.ts';
import { createWaterSpray, SPRAY } from '../fx/water-spray.ts';
import { SCRAPE } from '../fx/wall-scrape.ts';
import type { Mover } from '../render/camera-shutter.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';
import { createRivalEngine } from './rival-engines.ts';
import { RIVAL_VOICE, RIVAL_VOICES, type RivalVoices } from './rival-voices.ts';
import { radialGlowTexture, smokeTexture } from './textures.ts';

export const RIVAL_FX = {
  smoke: { capacity: 620, gravity: -0.9, drag: 1.2, rate: 78, from: 0.16, fullSlide: 13, height: 0.13, thinnest: 0.6, least: 0.01, thickShare: 0.56 },
  sparks: { capacity: 320, gravity: 9, drag: 0.6, streak: 0.02, height: [0.36, 0.62], size: [0.016, 0.005], life: [0.22, 0.5], perForce: 2.4, most: 34, carry: [0.35, 0.95], out: 2.4, up: 3.2, along: 0.16, spread: 2.6, fromForce: 0.8, fromSlide: 5, slideApart: 0.045, always: 3, atSlide: 2, aside: 0.2, trail: [0.4, 0.1], upPerForce: 0.08 },
  marks: { from: 0.2, full: 7 },
  steam: { rate: 15, at: [0, 0.98, -1.2], wide: 0.5, carry: 0.62, loose: 0.6, rise: [1.1, 2.1], size: [0.4, 2.5], life: [0.9, 1.7], light: [0.56, 0.57, 0.59], dark: [0.12, 0.12, 0.13], alpha: 0.26, burn: [0.82, 1] },
  splash: { level: -6.6, count: 70, up: [5, 15], out: 6, size: [0.5, 3.6], life: [0.7, 1.5], colour: [0.72, 0.77, 0.8], alpha: 0.5 },
  dragging: { from: 0.55, speed: [9, 40], rate: 46, at: [0.72, 0.05, 0.12], up: 1.6, back: 0.55, loose: 1.2 },
  wheels: [[-0.896, 1.325], [0.896, 1.325], [-0.929, -1.325], [0.929, -1.325]],
  slipSpeed: 0.5,
} as const;

type Pool = Pick<Particles, 'spawn' | 'update' | 'clear'> & Partial<Pick<Particles, 'follow'>>;

export interface RivalPools {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Mesh[];
  readonly smoke: Pool;
  readonly sparks: Pool;
}

export function rivalPools(): RivalPools {
  const { smoke: vapour, sparks: glow } = RIVAL_FX, group = new THREE.Group();
  const smoke = new Particles({ capacity: vapour.capacity, map: smokeTexture(), atlasColumns: VAPOUR.tileColumns, additive: false, gravity: vapour.gravity, drag: vapour.drag, nearFade: PARTICLE.nearFade, clearOfCar: { tile: VAPOUR_TILE.spray, left: SPRAY.overRival, cars: RIVAL_VOICES.engines.length } });
  const sparks = new Particles({ capacity: glow.capacity, map: radialGlowTexture(), additive: true, gravity: glow.gravity, drag: glow.drag, streakSeconds: glow.streak });
  for (const { object } of [smoke, sparks]) object.layers.set(UNREFLECTED_LAYER);
  sparks.object.layers.enable(0);
  smoke.ground = Number.NEGATIVE_INFINITY;
  group.add(smoke.object, sparks.object);
  return { group, overlays: [smoke.object, sparks.object], smoke, sparks };
}

export type WheelPlace = readonly [x: number, z: number];

export interface FxFrame {
  readonly track: Track;
  readonly ways?: Ways | null | undefined;
  readonly skids: Pick<SkidMarks, 'mark' | 'lift'>;
  readonly dt: number;
  readonly wet?: number;
  readonly daylight?: number;
  readonly wheels?: readonly (readonly WheelPlace[])[] | undefined;
  readonly bodies?: readonly Pick<Mover, 'matrix'>[] | undefined;
  readonly tyres?: Pick<TyreSmoke, 'ready' | 'puff' | 'follow'> | undefined;
}

const between = ([from, to]: readonly [number, number]): number => from + (to - from) * Math.random();
const around = (reach: number): number => (Math.random() * 2 - 1) * reach;

export interface WheelSlide {
  readonly x: number;
  readonly z: number;
  readonly slide: number;
}

export function wheelSlides({ body, loose }: Pick<Rival, 'body' | 'loose'>, wheels: readonly WheelPlace[] = RIVAL_FX.wheels): WheelSlide[] {
  if (!loose) return [];
  const sin = Math.sin(body.yaw), cos = Math.cos(body.yaw);
  return wheels.map(([px, pz]) => {
    const front = pz > 0, rx = px * cos + pz * sin, rz = -px * sin + pz * cos, ux = body.vx + body.turn * rz, uz = body.vz - body.turn * rx, heading = body.yaw + (front ? loose.steer : 0);
    const across = Math.abs(ux * Math.cos(heading) - uz * Math.sin(heading)), lock = front ? loose.front : loose.rear, along = Math.abs(ux * Math.sin(heading) + uz * Math.cos(heading));
    const dragged = loose.phase === 'gather' ? (front ? 0 : LOOSE.wheelspin * lock) : along * lock;
    return { x: body.x + rx, z: body.z + rz, slide: Math.hypot(Math.max(0, across - RIVAL_FX.slipSpeed), dragged) };
  });
}

export function createRivalFx({ smoke, sparks }: Pick<RivalPools, 'smoke' | 'sparks'>, voices: RivalVoices = RIVAL_VOICES) {
  const smokeDebt = [0, 0, 0], steamDebt = [0, 0, 0], dragDebt = [0, 0, 0], sunk = [false, false, false], shelter = [0, 0, 0], engines = voices.engines.map(() => createRivalEngine()), sprays = voices.engines.map((_, seat) => createWaterSpray((puff) => smoke.spawn({ ...puff, car: seat }), SPRAY.rival));
  let slideDue = 0, hitDue = 0;

  function shower({ x, z, ground, nx, nz, vx, vz, force, sliding }: RoadHit, count: number): void {
    const rules = RIVAL_FX.sparks, tx = -nz, tz = nx, long = Math.hypot(vx, vz) || 1;
    for (let i = 0; i < count; i++) {
      const carry = between(rules.carry), out = around(rules.out), wide = around(rules.spread) + (Math.random() < 0.5 ? -1 : 1) * sliding * rules.along * Math.random(), trail = around(rules.trail[0]) * long * rules.trail[1];
      sparks.spawn({
        x: x + tx * around(rules.aside), y: ground + between(rules.height), z: z + tz * around(rules.aside),
        vx: vx * carry + nx * out + tx * wide + vx / long * trail, vy: Math.random() * rules.up * (1 + force * rules.upPerForce), vz: vz * carry + nz * out + tz * wide + vz / long * trail,
        life: between(rules.life), startSize: rules.size[0], endSize: rules.size[1], colour: SCRAPE.colour, alpha: 1, floor: ground,
      });
    }
  }

  function ring({ rival, x, z, ground, force, player }: RoadHit): void {
    const { hit } = RIVAL_VOICE;
    if (player || force < hit.from || hitDue > 0) return;
    hitDue = hit.apart;
    const chosen = force > hit.heavy ? voices.heavy : force > hit.medium ? voices.medium : voices.light;
    chosen.place.set(x, ground, z);
    chosen.shelter = rival ? shelter[rival.seat] ?? 0 : 0;
    chosen.loud = lerp(...hit.loud, smoothstep(0, hit.full, force));
    chosen.rate = hit.rate[0] + Math.random() * hit.rate[1];
    chosen.takes += 1;
  }

  function burnRubber(rival: Rival, wheels: readonly WheelSlide[], { track, ways, skids, dt, tyres }: FxFrame): number {
    const rules = RIVAL_FX.smoke, { marks } = RIVAL_FX, { seat, body } = rival, { track: road, metres } = footingOf(rival, track, ways), index = Math.round(mod(metres, road.length) / road.spacing);
    let hardest = 0;
    RIVAL_FX.wheels.forEach((_, i) => {
      const wheel = wheels[i], mark = SKID_WHEELS.player + seat * RIVAL_FX.wheels.length + i;
      if (!wheel || rival.airborne || wheel.slide < marks.from || road.relief?.passing?.(metres)) {
        skids.lift(mark);
        return;
      }
      hardest = Math.max(hardest, wheel.slide);
      skids.mark(mark, wheel.x, wheel.z, smoothstep(marks.from, marks.full, wheel.slide), wheelSurface(road, index, wheel.x, wheel.z));
    });
    const strength = rival.airborne ? 0 : clamp(hardest / rules.fullSlide, 0, 1), thick = tyres?.ready ? tyres : null, push = rearSmoke(strength, Math.hypot(body.vx, body.vz));
    smokeDebt[seat] = strength < rules.from ? 0 : (smokeDebt[seat] ?? 0) + (thick ? push.rate * rules.thickShare : strength * rules.rate) * dt;
    while ((smokeDebt[seat] ?? 0) >= 1) {
      smokeDebt[seat] = (smokeDebt[seat] ?? 0) - 1;
      const wheel = wheels[Math.floor(Math.random() * wheels.length)], late = Math.random() * dt;
      if (!wheel || Math.random() > wheel.slide / Math.max(hardest, rules.least)) continue;
      if (thick) {
        thick.puff({ x: wheel.x - body.vx * late, y: rival.height + TYRE_SMOKE.contact[0], z: wheel.z - body.vz * late, vx: body.vx, vz: body.vz, ground: rival.height, thick: push.thick, late, car: seat + 1 });
        continue;
      }
      smoke.spawn({
        x: wheel.x - body.vx * late, y: rival.height + rules.height, z: wheel.z - body.vz * late,
        vx: body.vx * VAPOUR.tyreCarry + around(VAPOUR.tyreJitter), vy: between(VAPOUR.tyreRise), vz: body.vz * VAPOUR.tyreCarry + around(VAPOUR.tyreJitter),
        life: between(VAPOUR.tyreLife), startSize: between(VAPOUR.tyreStartSize), endSize: between(VAPOUR.tyreEndSize), colour: VAPOUR.smokeColour, alpha: VAPOUR.smokeAlpha * lerp(rules.thinnest, 1, strength), tile: VAPOUR_TILE.rubber,
      });
    }
    return strength;
  }

  function steam(rival: Rival, dt: number): void {
    const rules = RIVAL_FX.steam, { seat, body, harm } = rival, share = steamOf(harm);
    steamDebt[seat] = share > 0 && !rival.sunk ? (steamDebt[seat] ?? 0) + share * rules.rate * dt : 0;
    const [ax, ay, az] = rules.at, sin = Math.sin(body.yaw), cos = Math.cos(body.yaw), burn = smoothstep(...rules.burn, harm.total), [lr, lg, lb] = rules.light, [dr, dg, db] = rules.dark;
    while ((steamDebt[seat] ?? 0) >= 1) {
      steamDebt[seat] = (steamDebt[seat] ?? 0) - 1;
      const px = ax + around(rules.wide), late = Math.random() * dt;
      smoke.spawn({
        x: body.x + px * cos + az * sin - body.vx * late, y: rival.height + ay, z: body.z - px * sin + az * cos - body.vz * late,
        vx: body.vx * rules.carry + around(rules.loose), vy: between(rules.rise), vz: body.vz * rules.carry + around(rules.loose),
        life: between(rules.life), startSize: rules.size[0], endSize: rules.size[1], colour: [lerp(lr, dr, burn), lerp(lg, dg, burn), lerp(lb, db, burn)], alpha: rules.alpha * share, tile: VAPOUR_TILE.dust,
      });
    }
  }

  function drag({ seat, body, harm, height, airborne }: Rival, dt: number): void {
    const rules = RIVAL_FX.dragging, { rear, front, side } = harm.bumper, speed = Math.hypot(body.vx, body.vz), hanging = Math.max(rear, front), sin = Math.sin(body.yaw), cos = Math.cos(body.yaw);
    dragDebt[seat] = hanging < rules.from || airborne ? 0 : (dragDebt[seat] ?? 0) + smoothstep(...rules.speed, speed) * hanging * rules.rate * dt;
    const [ax, ay, inset] = rules.at, px = side * ax, pz = rear >= front ? body.hull.rear + inset : body.hull.front - inset;
    while ((dragDebt[seat] ?? 0) >= 1) {
      dragDebt[seat] = (dragDebt[seat] ?? 0) - 1;
      const late = Math.random() * dt;
      sparks.spawn({
        x: body.x + px * cos + pz * sin - body.vx * late, y: height + ay, z: body.z - px * sin + pz * cos - body.vz * late, vx: body.vx * rules.back + around(rules.loose), vy: Math.random() * rules.up, vz: body.vz * rules.back + around(rules.loose),
        life: between(RIVAL_FX.sparks.life), startSize: RIVAL_FX.sparks.size[0], endSize: RIVAL_FX.sparks.size[1], colour: SCRAPE.colour, alpha: 1, floor: height,
      });
    }
  }

  function spray({ seat, body, height, airborne, sunk: under }: Rival, slide: number, { wet = 0, daylight = 0, wheels, dt }: FxFrame): void {
    const sin = Math.sin(body.yaw), cos = Math.cos(body.yaw), rear = (wheels?.[seat] ?? RIVAL_FX.wheels).filter(([, z]) => z < 0).map(([x, z]) => ({ x, z }));
    sprays[seat]?.emit({ vx: body.vx, vz: body.vz, wet: airborne || under ? 0 : wet * (1 - (shelter[seat] ?? 0)), slide, daylight }, rear, { localToWorld: (x, y, z, out) => out.set(body.x + x * cos + z * sin, height + y, body.z - x * sin + z * cos) }, dt);
  }

  function splash(rival: Rival): void {
    const rules = RIVAL_FX.splash, { seat, body } = rival, afloat = rival.craft.kind === 'boat', under = afloat || rival.height < rules.level;
    if (under && !sunk[seat]) {
      voices.splash.place.set(body.x, rules.level, body.z);
      voices.splash.loud = 1;
      voices.splash.takes += 1;
    }
    if (under && !afloat && !sunk[seat]) for (let i = 0; i < rules.count; i++) {
      const angle = Math.random() * Math.PI * 2, out = Math.random() * rules.out;
      smoke.spawn({ x: body.x + Math.cos(angle), y: rules.level, z: body.z + Math.sin(angle) * 2, vx: Math.cos(angle) * out, vy: between(rules.up), vz: Math.sin(angle) * out, life: between(rules.life), startSize: rules.size[0], endSize: rules.size[1], colour: rules.colour, alpha: rules.alpha, tile: VAPOUR_TILE.spray, car: seat });
    }
    sunk[seat] = under;
  }

  function hush(): void {
    for (const voice of voices.skids) voice.loud = 0;
    engines.forEach((engine, seat) => {
      const voice = voices.engines[seat];
      if (voice) engine.stop(voice);
    });
  }

  return {
    clear(): void {
      smoke.clear();
      sparks.clear();
      smokeDebt.fill(0);
      steamDebt.fill(0);
      dragDebt.fill(0);
      for (const wake of sprays) wake.clear();
      hush();
    },
    hit(hit: RoadHit): void {
      const rules = RIVAL_FX.sparks;
      ring(hit);
      if (hit.force > rules.fromForce) shower(hit, Math.round(Math.min(rules.most, rules.always + hit.force * rules.perForce)));
      else if (hit.sliding > rules.fromSlide && slideDue <= 0) {
        slideDue = rules.slideApart;
        shower(hit, rules.atSlide);
      }
    },
    update(rivals: readonly Rival[], frame: FxFrame): void {
      const { dt } = frame, { skid } = RIVAL_VOICE;
      slideDue -= dt;
      hitDue -= dt;
      if (dt <= 0) hush();
      else for (const rival of rivals) {
        const { seat, body } = rival, strength = burnRubber(rival, wheelSlides(rival, frame.wheels?.[seat]), frame), voice = voices.skids[seat], motor = voices.engines[seat], root = frame.bodies?.[seat]?.matrix, covered = shelter[seat] = tunnelShelter(mod(rival.distance, frame.track.length));
        if (root) {
          frame.tyres?.follow(seat + 1, root, body.hull);
          smoke.follow?.(seat, root, body.hull);
        }
        spray(rival, strength, frame);
        steam(rival, dt);
        drag(rival, dt);
        splash(rival);
        if (motor) {
          engines[seat]?.run(rival, motor, dt);
          motor.shelter = covered;
        }
        if (!voice) continue;
        voice.shelter = covered;
        voice.place.set(body.x, rival.height + 0.5, body.z);
        voice.loud = damp(voice.loud, strength * skid.loud, strength * skid.loud > voice.loud ? skid.rise : skid.fall, dt);
        voice.rate = skid.rate[0] + skid.rate[1] * clamp(Math.hypot(body.vx, body.vz) / skid.fast, 0, 1);
      }
      smoke.update(dt);
      sparks.update(dt);
    },
  };
}

export type RivalFx = ReturnType<typeof createRivalFx>;
