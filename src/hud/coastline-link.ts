import { isPortalMode } from '../portal/builds.ts';
import { createHudIcon } from './icons.ts';

export const COASTLINE = {
  href: 'https://coastline.openwebarcade.com/',
  lead: 'Bigger and better',
  action: 'Play Coastline',
} as const;

export interface FrameLike {
  readonly parent: unknown;
}

export function showsCoastlineLink(mode: string, frame: FrameLike): boolean {
  return !isPortalMode(mode) && frame.parent === frame;
}

function part(className: string, text: string): HTMLSpanElement {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = text;
  return element;
}

export function createCoastlineLink(): HTMLAnchorElement {
  const link = document.createElement('a');
  link.className = 'coastline-link';
  link.href = COASTLINE.href;
  link.target = '_blank';
  link.rel = 'noopener';
  link.append(part('coastline-lead', COASTLINE.lead), part('coastline-action', COASTLINE.action), createHudIcon('forward', 'hud-icon coastline-arrow'));
  link.addEventListener('keydown', (event) => {
    if (event.code === 'Enter') event.stopPropagation();
  });
  link.addEventListener('click', () => link.blur());
  return link;
}
