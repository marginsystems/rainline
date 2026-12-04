import type { Road } from '../../sim/world/roads.ts';
import type { World } from '../../sim/world/world.ts';
import { stepSpring, UI_SPRINGS, type SpringState } from '../ui-spring.ts';
import { createSwapText } from './swap-text.ts';
import '../styles/world.css';

export const MINIMAP = {
  size: 196,
  metresAcross: 520,
  atlasPixelsPerMetre: 0.5,
  atlasMargin: 60,
  roadColour: { highway: '#c9ccd2', street: '#8b9099', canyon: '#b59d78', pier: '#9b8466' },
  roadScale: 1.6,
  sandColour: 'rgba(170, 150, 110, 0.35)',
  seaColour: 'rgba(40, 70, 95, 0.55)',
  routeColour: '#62e4ff',
  routeWidth: 4,
  garageColour: '#ffb648',
  playerColour: '#f3f6fb',
  copRed: '#ff4a3d',
  copBlue: '#4aa3ff',
  friendColour: '#7dffb0',
  dotRadius: 4,
  redrawSeconds: 1 / 30,
  arrestShowFrom: 0.01,
  arrestUrgentFrom: 0.65,
  stars: 5,
} as const;

export interface MapDot {
  readonly x: number;
  readonly z: number;
  readonly kind: 'cop' | 'friend';
  readonly flash: boolean;
}

export interface WorldHudView {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly wanted: number;
  readonly evade: number;
  readonly bust: number;
  readonly route: readonly (readonly [number, number])[] | null;
  readonly destination: string;
  readonly metres: number | null;
  readonly road: string;
  readonly dots: readonly MapDot[];
  readonly online: string;
  readonly garagePrompt: string | null;
}

export interface GarageChoice {
  readonly id: string;
  readonly label: string;
}

export interface WorldHud {
  readonly element: HTMLElement;
  update(view: WorldHudView, dt: number): void;
  openGarage(name: string, destinations: readonly GarageChoice[], current: string): void;
  closeGarage(): void;
  onDriveOut(handler: () => void): void;
  onDestination(handler: (id: string) => void): void;
  flash(text: string, tone: 'wanted' | 'clear' | 'busted'): void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  if (text) element.textContent = text;
  return element;
}

function drawAtlas(world: World): { canvas: HTMLCanvasElement; minX: number; minZ: number } {
  const { minX, maxX, minZ, maxZ } = world.map.bounds;
  const margin = MINIMAP.atlasMargin, scale = MINIMAP.atlasPixelsPerMetre;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((maxX - minX + margin * 2) * scale);
  canvas.height = Math.ceil((maxZ - minZ + margin * 2) * scale);
  const context = canvas.getContext('2d');
  if (!context) return { canvas, minX: minX - margin, minZ: minZ - margin };
  const px = (x: number): number => (x - minX + margin) * scale, pz = (z: number): number => (z - minZ + margin) * scale;
  context.fillStyle = MINIMAP.seaColour;
  context.fillRect(0, pz(world.map.shoreZ), canvas.width, canvas.height);
  for (const mound of world.mounds) {
    context.fillStyle = 'rgba(70, 90, 60, 0.45)';
    context.beginPath();
    context.ellipse(px(mound.x), pz(mound.z), mound.rx * scale, mound.rz * scale, 0, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (const block of world.blocks) context.fillRect(px(block.minX), pz(block.minZ), (block.maxX - block.minX) * scale, (block.maxZ - block.minZ) * scale);
  const stroke = (road: Road): void => {
    context.strokeStyle = MINIMAP.roadColour[road.kind];
    context.lineWidth = Math.max(1.5, road.halfWidth * 2 * scale * MINIMAP.roadScale);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    road.samples.forEach((sample, i) => (i === 0 ? context.moveTo(px(sample.x), pz(sample.z)) : context.lineTo(px(sample.x), pz(sample.z))));
    if (road.closed) context.closePath();
    context.stroke();
  };
  for (const road of world.roads) if (road.kind !== 'highway') stroke(road);
  for (const road of world.roads) if (road.kind === 'highway') stroke(road);
  return { canvas, minX: minX - margin, minZ: minZ - margin };
}

export function createWorldHud(world: World): WorldHud {
  const root = make('div', 'world-hud');
  const wanted = make('div', 'panel wanted');
  const stars = make('div', 'stars');
  const starElements: HTMLElement[] = [];
  for (let i = 0; i < MINIMAP.stars; i++) {
    const star = make('i', 'star', '★');
    stars.append(star);
    starElements.push(star);
  }
  const heatLabel = createSwapText('heat', '');
  wanted.append(stars, heatLabel.element);
  const arrest = make('div', 'panel arrest');
  const bustBar = make('div', 'bar bust'), bustFill = make('i', '');
  bustBar.append(bustFill);
  arrest.append(make('div', 'arrest-label', 'ARREST'), bustBar);

  const map = make('div', 'panel minimap');
  const canvas = make('canvas', 'map');
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(MINIMAP.size * ratio);
  canvas.height = Math.round(MINIMAP.size * ratio);
  const where = createSwapText('where', '');
  const gps = createSwapText('gps', '');
  const online = createSwapText('online', '');
  map.append(canvas, where.element, gps.element, online.element);

  const prompt = createSwapText('garage-prompt', '');
  const banner = createSwapText('world-banner', '');

  const garage = make('section', 'garage');
  const garageTitle = createSwapText('garage-title', '');
  const routeList = make('div', 'garage-routes');
  const driveOut = make('button', 'start drive-out', 'Drive out');
  driveOut.type = 'button';
  garage.append(make('div', 'label', 'Garage'), garageTitle.element, make('div', 'label', 'GPS'), routeList, driveOut);
  root.append(wanted, arrest, map, prompt.element, banner.element, garage);

  const atlas = drawAtlas(world);
  const context = canvas.getContext('2d');
  const driveHandlers: (() => void)[] = [];
  const destinationHandlers: ((id: string) => void)[] = [];
  driveOut.addEventListener('click', () => {
    driveOut.blur();
    for (const handler of driveHandlers) handler();
  });
  const fills: SpringState[] = starElements.map(() => ({ x: 0, v: 0 }));
  const bust: SpringState = { x: 0, v: 0 };
  const arrestShown: SpringState = { x: 0, v: 0 };
  let redrawIn = 0, bannerTimer = 0, seconds = 0;

  const draw = (view: WorldHudView): void => {
    if (!context) return;
    const size = canvas.width, half = size / 2;
    const unit = size / (canvas.clientWidth || MINIMAP.size);
    const scale = size / MINIMAP.metresAcross;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, size, size);
    context.save();
    context.beginPath();
    context.arc(half, half, half, 0, Math.PI * 2);
    context.clip();
    context.fillStyle = 'rgba(8, 10, 18, 0.55)';
    context.fillRect(0, 0, size, size);
    context.translate(half, half);
    context.rotate(view.yaw + Math.PI);
    context.scale(scale, scale);
    context.translate(-view.x, -view.z);
    const atlasScale = 1 / MINIMAP.atlasPixelsPerMetre;
    context.drawImage(atlas.canvas, atlas.minX, atlas.minZ, atlas.canvas.width * atlasScale, atlas.canvas.height * atlasScale);
    if (view.route && view.route.length > 1) {
      context.strokeStyle = MINIMAP.routeColour;
      context.lineWidth = (MINIMAP.routeWidth * unit) / scale;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      view.route.forEach(([x, z], i) => (i === 0 ? context.moveTo(x, z) : context.lineTo(x, z)));
      context.stroke();
    }
    const dot = (x: number, z: number, colour: string, radius: number): void => {
      context.fillStyle = colour;
      context.beginPath();
      context.arc(x, z, (radius * unit) / scale, 0, Math.PI * 2);
      context.fill();
    };
    for (const garageSpot of world.garages) dot(garageSpot.x, garageSpot.z, MINIMAP.garageColour, MINIMAP.dotRadius + 1);
    const blink = Math.floor(seconds * 6) % 2 === 0;
    for (const mark of view.dots) {
      const colour = mark.kind === 'friend' ? MINIMAP.friendColour : mark.flash && blink ? MINIMAP.copBlue : MINIMAP.copRed;
      dot(mark.x, mark.z, colour, MINIMAP.dotRadius);
    }
    context.restore();
    context.save();
    context.translate(half, half);
    context.fillStyle = MINIMAP.playerColour;
    context.beginPath();
    const arrow = 9 * unit;
    context.moveTo(0, -arrow);
    context.lineTo(arrow * 0.7, arrow * 0.8);
    context.lineTo(0, arrow * 0.4);
    context.lineTo(-arrow * 0.7, arrow * 0.8);
    context.closePath();
    context.fill();
    context.restore();
  };

  return {
    element: root,
    update(view, dt) {
      seconds += dt;
      fills.forEach((fill, i) => {
        stepSpring(fill, view.wanted > i ? 1 : 0, UI_SPRINGS.bouncy, dt);
        const star = starElements[i];
        if (!star) return;
        star.style.opacity = (0.18 + 0.82 * Math.max(0, Math.min(1, fill.x))).toFixed(3);
        star.style.transform = `scale(${(0.7 + 0.3 * fill.x).toFixed(3)})`;
      });
      stepSpring(bust, view.bust, UI_SPRINGS.snappy, dt);
      bustFill.style.transform = `scaleX(${Math.max(0, Math.min(1, bust.x)).toFixed(3)})`;
      stepSpring(arrestShown, view.wanted > 0 && view.bust > MINIMAP.arrestShowFrom ? 1 : 0, UI_SPRINGS.bouncy, dt);
      const shown = Math.max(0, Math.min(1.2, arrestShown.x));
      arrest.style.opacity = Math.min(1, shown).toFixed(3);
      arrest.style.transform = `translateY(${((1 - shown) * -10).toFixed(2)}px) scale(${(0.94 + 0.06 * shown).toFixed(3)})`;
      arrest.classList.toggle('urgent', view.bust > MINIMAP.arrestUrgentFrom);
      wanted.classList.toggle('hot', view.wanted > 0);
      wanted.classList.toggle('evading', view.evade > 0.05);
      redrawIn -= dt;
      if (redrawIn > 0) return;
      redrawIn = MINIMAP.redrawSeconds;
      heatLabel.set(view.wanted === 0 ? '' : view.bust > 0.05 ? 'PULL OVER' : view.evade > 0.05 ? `LOSING THEM ${Math.round(view.evade * 100)}%` : 'WANTED');
      where.set(view.road);
      gps.set(view.metres === null ? '' : `${view.destination}  ·  ${view.metres < 1000 ? `${Math.round(view.metres / 10) * 10} m` : `${(view.metres / 1000).toFixed(1)} km`}`);
      online.set(view.online);
      prompt.set(view.garagePrompt ?? '');
      draw(view);
    },
    openGarage(name, destinations, current) {
      garageTitle.set(name);
      routeList.replaceChildren(...destinations.map((choice) => {
        const button = make('button', 'route-choice', choice.label);
        button.type = 'button';
        button.classList.toggle('active', choice.id === current);
        button.addEventListener('click', () => {
          button.blur();
          for (const other of routeList.children) other.classList.toggle('active', other === button);
          for (const handler of destinationHandlers) handler(choice.id);
        });
        return button;
      }));
      root.dataset['garage'] = 'open';
    },
    closeGarage() {
      delete root.dataset['garage'];
      routeList.replaceChildren();
    },
    onDriveOut(handler) { driveHandlers.push(handler); },
    onDestination(handler) { destinationHandlers.push(handler); },
    flash(text, tone) {
      banner.element.dataset['tone'] = tone;
      banner.set(text);
      window.clearTimeout(bannerTimer);
      bannerTimer = window.setTimeout(() => banner.set(''), 2600);
    },
  };
}
