import * as THREE from 'three';
import { FACE_CODE, WRAP, type MarkName, type PlacedMark } from './car-livery.ts';

export const MARKS = {
  width: 2048,
  height: 1024,
  anisotropy: 16,
  face: '"Barlow Condensed", "Arial Narrow", sans-serif',
  weight: 800,
  lean: 0.2,
  inset: 10,
  facing: 0.42,
  clear: 0.06,
} as const;

interface Cell {
  readonly box: readonly [number, number, number, number];
  readonly text: string;
  readonly lean: number;
}

export const MARK_CELLS: Readonly<Record<MarkName, Cell>> = {
  wordmark: { box: [0, 0, 2048, 300], text: 'RAINLINE', lean: MARKS.lean },
  number: { box: [0, 320, 740, 480], text: '61', lean: MARKS.lean },
  radio: { box: [760, 320, 1288, 190], text: 'POTHOLE FM', lean: 0 },
  olio: { box: [760, 530, 1288, 190], text: 'OLIO SERENA', lean: 0 },
  course: { box: [760, 740, 1288, 190], text: 'MIRAGE COAST', lean: MARKS.lean },
  chevrons: { box: [0, 830, 740, 180], text: '', lean: 0 },
};

export const MARK_CHEVRONS = { count: 5, thickness: 0.52 } as const;

export const markAspect = (name: MarkName): number => MARK_CELLS[name].box[3] / MARK_CELLS[name].box[2];

function drawChevrons(context: CanvasRenderingContext2D, [left, top, width, height]: Cell['box']): void {
  const { count, thickness } = MARK_CHEVRONS, inset = MARKS.inset, point = height / 2 - inset;
  const step = (width - inset * 2 - point) / count, band = step * thickness;
  for (let i = 0; i < count; i++) {
    const x = left + inset + i * step;
    context.beginPath();
    context.moveTo(x, top + inset);
    context.lineTo(x + band, top + inset);
    context.lineTo(x + band + point, top + height / 2);
    context.lineTo(x + band, top + height - inset);
    context.lineTo(x, top + height - inset);
    context.lineTo(x + point, top + height / 2);
    context.closePath();
    context.fill();
  }
}

function drawText(context: CanvasRenderingContext2D, { box, text, lean }: Cell): void {
  const [left, top, width, height] = box;
  context.font = `${MARKS.weight} ${height}px ${MARKS.face}`;
  const size = context.measureText(text);
  const tall = size.actualBoundingBoxAscent + size.actualBoundingBoxDescent, wide = size.actualBoundingBoxLeft + size.actualBoundingBoxRight;
  if (tall <= 0 || wide <= 0) return;
  const down = (height - MARKS.inset * 2) / tall, slant = lean * (height - MARKS.inset * 2);
  const over = (width - MARKS.inset * 2 - slant) / wide;
  context.save();
  context.transform(1, 0, -lean, 1, left + MARKS.inset + slant, top + MARKS.inset);
  context.scale(over, down);
  context.fillText(text, size.actualBoundingBoxLeft, size.actualBoundingBoxAscent);
  context.restore();
}

export async function loadMarks(number: string = MARK_CELLS.number.text): Promise<THREE.DataTexture> {
  const canvas = document.createElement('canvas');
  canvas.width = MARKS.width;
  canvas.height = MARKS.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const cover = new Uint8Array(MARKS.width * MARKS.height);
  if (context) {
    await document.fonts.load(`${MARKS.weight} 100px ${MARKS.face}`).catch(() => []);
    context.fillStyle = '#fff';
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
    for (const cell of Object.values(MARK_CELLS)) {
      if (cell.text) drawText(context, cell === MARK_CELLS.number ? { ...cell, text: number } : cell);
      else drawChevrons(context, cell.box);
    }
    const { data } = context.getImageData(0, 0, MARKS.width, MARKS.height);
    for (let i = 0; i < cover.length; i++) cover[i] = data[i * 4 + 3] ?? 0;
  }
  const texture = new THREE.DataTexture(cover, MARKS.width, MARKS.height, THREE.RedFormat);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = MARKS.anisotropy;
  texture.needsUpdate = true;
  return texture;
}

export const MARKS_GLSL = `
uniform sampler2D tMarks;
uniform vec4 uMarkAt[${WRAP.marks}];
uniform vec4 uMarkCell[${WRAP.marks}];
uniform vec3 uMarkKind[${WRAP.marks}];
uniform int uMarks;
float markClear = 0.0;
vec2 markPlane(vec3 p, float face, float side){
  return face < 0.5 ? vec2(-p.x, p.y) : face < 1.5 ? vec2(-side * p.z, p.y) : vec2(-p.x, p.z);
}
void stampMarks(vec3 p, vec3 across, vec3 down, vec3 way, inout vec3 colour, inout vec2 sheen){
  float side = p.x > 0.0 ? 1.0 : -1.0;
  for (int i = 0; i < ${WRAP.marks}; i++) {
    if (i >= uMarks) break;
    float face = uMarkKind[i].x;
    float facing = face < 0.5 ? -way.z : face < 1.5 ? abs(way.x) : way.y;
    if (facing < ${MARKS.facing}) continue;
    vec4 at = uMarkAt[i];
    vec2 middle = face < 0.5 ? vec2(-at.x, at.y) : face < 1.5 ? vec2(-side * at.x, at.y) : vec2(-at.x, at.y);
    mat2 fit = mat2(at.z, -at.w, at.w, at.z);
    vec2 local = fit * (markPlane(p, face, side) - middle);
    local.y /= uMarkKind[i].z;
    vec2 beyond = max(abs(local) - 0.5, 0.0) * vec2(1.0, uMarkKind[i].z);
    markClear = max(markClear, 1.0 - smoothstep(0.0, ${MARKS.clear}, length(beyond) / length(at.zw)));
    if (beyond.x + beyond.y > 0.0) continue;
    vec2 alongX = fit * markPlane(across, face, side), alongY = fit * markPlane(down, face, side);
    alongX.y /= uMarkKind[i].z;
    alongY.y /= uMarkKind[i].z;
    vec4 cell = uMarkCell[i];
    vec2 flip = vec2(1.0, -1.0) * cell.zw;
    float cover = textureGrad(tMarks, cell.xy + (local * vec2(1.0, -1.0) + 0.5) * cell.zw, alongX * flip, alongY * flip).r;
    int ink = int(uMarkKind[i].y + 0.5);
    colour = mix(colour, uInk[ink].rgb, cover);
    sheen = mix(sheen, uInkSheen[ink], cover);
  }
}`;

export interface MarkUniforms {
  readonly tMarks: THREE.IUniform<THREE.Texture | null>;
  readonly uMarkAt: THREE.IUniform<THREE.Vector4[]>;
  readonly uMarkCell: THREE.IUniform<THREE.Vector4[]>;
  readonly uMarkKind: THREE.IUniform<THREE.Vector3[]>;
  readonly uMarks: THREE.IUniform<number>;
}

export function createMarkUniforms(texture: THREE.Texture | null): MarkUniforms {
  return {
    tMarks: { value: texture },
    uMarkAt: { value: Array.from({ length: WRAP.marks }, () => new THREE.Vector4()) },
    uMarkCell: { value: Array.from({ length: WRAP.marks }, () => new THREE.Vector4()) },
    uMarkKind: { value: Array.from({ length: WRAP.marks }, () => new THREE.Vector3(0, 0, 1)) },
    uMarks: { value: 0 },
  };
}

export function placeMarks(uniforms: MarkUniforms, marks: readonly PlacedMark[]): void {
  marks.slice(0, WRAP.marks).forEach((mark, index) => {
    const [x, y, width, height] = MARK_CELLS[mark.mark].box;
    uniforms.uMarkAt.value[index]?.set(mark.centre[0], mark.centre[1], Math.cos(mark.turn) / mark.width, Math.sin(mark.turn) / mark.width);
    uniforms.uMarkCell.value[index]?.set(x / MARKS.width, y / MARKS.height, width / MARKS.width, height / MARKS.height);
    uniforms.uMarkKind.value[index]?.set(FACE_CODE[mark.face], mark.ink, markAspect(mark.mark));
  });
  uniforms.uMarks.value = Math.min(marks.length, WRAP.marks);
}
