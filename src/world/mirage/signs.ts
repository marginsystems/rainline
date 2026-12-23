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

interface ShopSign {
  readonly name: string;
  readonly ground: string;
  readonly ink: string;
  readonly face: string;
}

const SERIF = "'Times New Roman', Georgia, serif", PLAIN = "'Helvetica Neue', Arial, sans-serif", HAND = "italic 'Times New Roman', Georgia, serif";

export const SHOPS: readonly ShopSign[] = [
  { name: 'BAR TRAMONTO', ground: '#5c1712', ink: '#ffe2b4', face: SERIF }, { name: 'Farmacia', ground: '#0d5a3a', ink: '#eafff0', face: PLAIN },
  { name: 'TABACCHI', ground: '#14264a', ink: '#f6f1df', face: PLAIN }, { name: 'Pizzeria Luna', ground: '#f0e2c2', ink: '#8c1f16', face: HAND },
  { name: 'HOTEL MAREA', ground: '#101418', ink: '#ffd79a', face: SERIF }, { name: 'Gelateria', ground: '#f3d9cf', ink: '#8a2e4a', face: HAND },
  { name: 'LIBRERIA', ground: '#1c3a34', ink: '#f2e6c8', face: SERIF }, { name: 'ottica viva', ground: '#e9ecec', ink: '#1a3e66', face: PLAIN },
  { name: 'PANIFICIO', ground: '#7a4a1c', ink: '#fff0d2', face: SERIF }, { name: 'Enoteca', ground: '#2d0f1a', ink: '#f0cf9c', face: HAND },
  { name: 'FERRAMENTA', ground: '#a8331a', ink: '#fff4e4', face: PLAIN }, { name: 'Trattoria Golfo', ground: '#14323e', ink: '#f7e8c8', face: SERIF },
  { name: 'EDICOLA', ground: '#c49a2a', ink: '#1d1710', face: PLAIN }, { name: 'Fiori', ground: '#eef0e2', ink: '#2c5a34', face: HAND },
  { name: 'CINEMA AURORA', ground: '#171022', ink: '#ffc88e', face: SERIF }, { name: 'autofficina', ground: '#23282c', ink: '#f0f0ea', face: PLAIN },
];

export const SHOP_SHEET = { columns: 2, rows: 8, width: 512, height: 128, tallest: 74, inset: 40 } as const;

export const shopSigns = (): THREE.CanvasTexture => paintedTexture(SHOP_SHEET.columns * SHOP_SHEET.width, SHOP_SHEET.rows * SHOP_SHEET.height, (context) => {
  const { columns, width, height, tallest, inset } = SHOP_SHEET;
  SHOPS.forEach(({ name, ground, ink, face }, i) => {
    const x = (i % columns) * width, y = Math.floor(i / columns) * height;
    context.fillStyle = ground;
    context.fillRect(x, y, width, height);
    context.fillStyle = ink;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const style = face.startsWith('italic') ? 'italic 700' : '700', family = face.replace('italic ', '');
    context.font = `${style} ${tallest}px ${family}`;
    context.fillText(name, x + width / 2, y + height / 2 + 4, width - inset * 2);
  });
});
