import { wrapAngle } from './math.ts';

export const GHOST = {
  version: 1,
  hz: 20,
  maxHz: 60,
  timeSlack: 1e-6,
  maxSeconds: 300,
  centimetresPerMetre: 100,
  yawScale: 10000,
  deltaLimit: 32767,
  headerBytes: 12,
  frameBytes: 7,
  maxFrames: 65535,
  brakingFlag: 1,
  boostingFlag: 2,
} as const;

export interface GhostFrame {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly flags: number;
}

export interface GhostRun {
  readonly hz: number;
  readonly frames: readonly GhostFrame[];
}

export interface GhostRecorder {
  readonly frames: GhostFrame[];
  full: boolean;
}

const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export const ghostFlags = (braking: boolean, boosting: boolean): number => (braking ? GHOST.brakingFlag : 0) + (boosting ? GHOST.boostingFlag : 0);

export const createGhostRecorder = (): GhostRecorder => ({ frames: [], full: false });

export function recordGhost(recorder: GhostRecorder, seconds: number, frame: GhostFrame): void {
  if (recorder.full) return;
  if (seconds > GHOST.maxSeconds) {
    recorder.full = true;
    return;
  }
  if (recorder.frames.length <= seconds * GHOST.hz + GHOST.timeSlack) recorder.frames.push(frame);
}

export const finishGhost = (recorder: GhostRecorder): GhostRun | null =>
  recorder.full || recorder.frames.length < 2 ? null : { hz: GHOST.hz, frames: recorder.frames };

export const ghostSeconds = (run: GhostRun): number => (run.frames.length - 1) / run.hz;

export function sampleGhost(run: GhostRun, seconds: number): GhostFrame | null {
  const last = run.frames.length - 1;
  if (last < 0 || !Number.isFinite(seconds) || seconds < 0) return null;
  const at = Math.min(seconds * run.hz, last);
  const index = Math.floor(at);
  const a = run.frames[index];
  const b = run.frames[Math.min(index + 1, last)];
  if (!a || !b) return null;
  const t = at - index;
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    yaw: wrapAngle(a.yaw + wrapAngle(b.yaw - a.yaw) * t),
    flags: t < 0.5 ? a.flags : b.flags,
  };
}

function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0, b = bytes[i + 1] ?? 0, c = bytes[i + 2] ?? 0;
    const chunk = (a << 16) | (b << 8) | c;
    const left = bytes.length - i;
    out += BASE64URL.charAt((chunk >> 18) & 63) + BASE64URL.charAt((chunk >> 12) & 63);
    if (left > 1) out += BASE64URL.charAt((chunk >> 6) & 63);
    if (left > 2) out += BASE64URL.charAt(chunk & 63);
  }
  return out;
}

function fromBase64Url(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null;
  const bytes = new Uint8Array(Math.floor((text.length * 3) / 4));
  let bits = 0, value = 0, at = 0;
  for (const char of text) {
    const digit = BASE64URL.indexOf(char);
    if (digit < 0) return null;
    value = ((value << 6) | digit) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[at++] = (value >> bits) & 255;
    }
  }
  return bytes;
}

const toCentimetres = (metres: number): number => Math.round(metres * GHOST.centimetresPerMetre);

export function encodeGhost(run: GhostRun): string | null {
  const count = run.frames.length;
  const first = run.frames[0];
  if (!first || count > GHOST.maxFrames || !Number.isInteger(run.hz) || run.hz < 1 || run.hz > GHOST.maxHz) return null;
  const buffer = new ArrayBuffer(GHOST.headerBytes + count * GHOST.frameBytes);
  const view = new DataView(buffer);
  view.setUint8(0, GHOST.version);
  view.setUint8(1, run.hz);
  view.setUint16(2, count, true);
  let px = toCentimetres(first.x), pz = toCentimetres(first.z);
  view.setInt32(4, px, true);
  view.setInt32(8, pz, true);
  for (let i = 0; i < count; i++) {
    const frame = run.frames[i];
    if (!frame || !Number.isFinite(frame.x) || !Number.isFinite(frame.z) || !Number.isFinite(frame.yaw)) return null;
    const qx = toCentimetres(frame.x), qz = toCentimetres(frame.z);
    const dx = qx - px, dz = qz - pz;
    if (Math.abs(dx) > GHOST.deltaLimit || Math.abs(dz) > GHOST.deltaLimit) return null;
    const at = GHOST.headerBytes + i * GHOST.frameBytes;
    view.setInt16(at, dx, true);
    view.setInt16(at + 2, dz, true);
    view.setInt16(at + 4, Math.round(wrapAngle(frame.yaw) * GHOST.yawScale), true);
    view.setUint8(at + 6, frame.flags & 255);
    px = qx;
    pz = qz;
  }
  return toBase64Url(new Uint8Array(buffer));
}

export function decodeGhost(text: string): GhostRun | null {
  const bytes = fromBase64Url(text);
  if (!bytes || bytes.length < GHOST.headerBytes) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const hz = view.getUint8(1), count = view.getUint16(2, true);
  if (view.getUint8(0) !== GHOST.version || hz < 1 || hz > GHOST.maxHz || count < 2) return null;
  if (bytes.length !== GHOST.headerBytes + count * GHOST.frameBytes) return null;
  let qx = view.getInt32(4, true), qz = view.getInt32(8, true);
  const frames: GhostFrame[] = [];
  for (let i = 0; i < count; i++) {
    const at = GHOST.headerBytes + i * GHOST.frameBytes;
    qx += view.getInt16(at, true);
    qz += view.getInt16(at + 2, true);
    frames.push({
      x: qx / GHOST.centimetresPerMetre,
      z: qz / GHOST.centimetresPerMetre,
      yaw: view.getInt16(at + 4, true) / GHOST.yawScale,
      flags: view.getUint8(at + 6),
    });
  }
  return { hz, frames };
}
