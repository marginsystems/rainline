import * as THREE from 'three';

export function paintedTexture(width: number, height: number, paint: (context: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context) paint(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export const exitSign = (): THREE.CanvasTexture => paintedTexture(256, 96, (context) => {
  context.fillStyle = '#0c8f4a';
  context.fillRect(0, 0, 256, 96);
  context.fillStyle = '#eafff2';
  context.fillRect(14, 14, 58, 68);
  context.fillStyle = '#0c8f4a';
  context.beginPath();
  context.arc(46, 28, 7, 0, Math.PI * 2);
  context.fill();
  context.lineWidth = 8;
  context.lineCap = 'round';
  context.strokeStyle = '#0c8f4a';
  context.beginPath();
  context.moveTo(43, 40);
  context.lineTo(38, 58);
  context.lineTo(52, 66);
  context.lineTo(50, 78);
  context.moveTo(38, 58);
  context.lineTo(26, 74);
  context.moveTo(30, 48);
  context.lineTo(43, 41);
  context.lineTo(56, 50);
  context.stroke();
  context.fillStyle = '#eafff2';
  context.font = '700 50px Arial, sans-serif';
  context.textBaseline = 'middle';
  context.fillText('ESCI', 88, 50);
  context.beginPath();
  context.moveTo(222, 28);
  context.lineTo(244, 48);
  context.lineTo(222, 68);
  context.closePath();
  context.fill();
});

export interface RoadSign {
  readonly ground: string;
  readonly lines: readonly (readonly [string, string])[];
}

export const ROAD_SIGNS: readonly RoadSign[] = [
  { ground: '#12407c', lines: [['CENTRO', '↑'], ['STAZIONE MARE', '↗']] },
  { ground: '#0c5a3c', lines: [['LIDO AZZURRO', '↑'], ['PORTO', '↗']] },
  { ground: '#12407c', lines: [['PONTE MOBILE', '↑'], ['LUNGOMARE', '↖']] },
  { ground: '#7a4a12', lines: [['PONTE MOBILE', '↑'], ['RALLENTARE', '!']] },
];

export const roadSign = (sign: RoadSign): THREE.CanvasTexture => paintedTexture(1024, 342, (context) => {
  context.fillStyle = sign.ground;
  context.fillRect(0, 0, 1024, 342);
  context.strokeStyle = '#f2f0e8';
  context.lineWidth = 9;
  context.beginPath();
  context.roundRect(14, 14, 996, 314, 26);
  context.stroke();
  context.fillStyle = '#f2f0e8';
  context.textBaseline = 'middle';
  sign.lines.forEach(([text, arrow], row) => {
    const y = 106 + row * 134;
    context.font = '600 104px "Helvetica Neue", Arial, sans-serif';
    context.fillText(text, 62, y, 740);
    context.font = '700 118px "Helvetica Neue", Arial, sans-serif';
    context.fillText(arrow, 872, y);
  });
});
