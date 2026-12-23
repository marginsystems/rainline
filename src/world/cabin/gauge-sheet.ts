import type * as THREE from 'three';
import { paintedTexture } from '../textures.ts';
import { COURSE_SCREEN, paintScreen, type ScreenMap } from './course-screen.ts';
import { DIAL_FACE, DIAL_FACES, paintDial } from './dial-face.ts';
import { glsl, vector } from './glsl.ts';

type Area = readonly [left: number, top: number, wide: number, tall: number];

export const GAUGE_SHEET = {
  size: [2048, 1024],
  main: [0, 0, DIAL_FACES.main.pixels, DIAL_FACES.main.pixels],
  boost: [1024, 0, DIAL_FACES.boost.pixels, DIAL_FACES.boost.pixels],
  heat: [1536, 0, DIAL_FACES.heat.pixels, DIAL_FACES.heat.pixels],
  screen: [1024, 512, ...COURSE_SCREEN.size],
  margin: 4,
} as const;

export function areaShare([left, top, wide, tall]: Area): Area {
  const [across, down] = GAUGE_SHEET.size;
  return [left / across, top / down, wide / across, tall / down];
}

export function gaugeSheet(map: ScreenMap): THREE.CanvasTexture {
  const { size, main, boost, heat, screen } = GAUGE_SHEET;
  const texture = paintedTexture(...size, (context) => {
    const within = ([left, top, wide, tall]: Area, paint: () => void): void => {
      context.save();
      context.beginPath();
      context.rect(left, top, wide, tall);
      context.clip();
      context.translate(left, top);
      paint();
      context.restore();
    };
    context.fillStyle = COURSE_SCREEN.back[1];
    context.fillRect(0, 0, ...size);
    within(main, () => paintDial(context, DIAL_FACES.main));
    within(boost, () => paintDial(context, DIAL_FACES.boost));
    within(heat, () => paintDial(context, DIAL_FACES.heat));
    within(screen, () => paintScreen(context, map));
  });
  texture.flipY = false;
  texture.anisotropy = DIAL_FACE.anisotropy;
  return texture;
}

const [, , mainWide, mainTall] = areaShare(GAUGE_SHEET.main), [screenLeft, screenTop, screenWide, screenTall] = areaShare(GAUGE_SHEET.screen);
const inset = [GAUGE_SHEET.margin / GAUGE_SHEET.size[0], GAUGE_SHEET.margin / GAUGE_SHEET.size[1]] as const;

export const GAUGE_FACE = `
bool onMain = vMapUv.x < ${glsl(mainWide)}, onScreen = !onMain && vMapUv.y > ${glsl(screenTop)};
vec2 faceStart = onMain ? vec2(0.0) : ${vector([screenLeft, screenTop])}, faceSize = onMain ? ${vector([mainWide, mainTall])} : ${vector([screenWide, screenTall])};
vec2 faceAt = (vMapUv - faceStart) / faceSize, faceAcross = dFdx(vMapUv), faceDown = dFdy(vMapUv);
vec2 faceSpot = onScreen ? clamp(vMapUv, ${vector([screenLeft + inset[0], screenTop + inset[1]])}, ${vector([screenLeft + screenWide - inset[0], screenTop + screenTall - inset[1]])}) : vMapUv;
diffuseColor.rgb *= textureGrad(map, faceSpot, faceAcross, faceDown).rgb;
faceAcross /= faceSize;
faceDown /= faceSize;`;
