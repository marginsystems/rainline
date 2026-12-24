import { ARCADE } from '../portal/arcade.ts';
import { isPortalMode } from '../portal/builds.ts';
import { isEmbeddedFrame } from './boot-flow.ts';
import { make } from './dom.ts';

export const MAKER = {
  id: 'maker',
  lead: 'Built by ',
  name: 'Mergestorm',
  href: 'https://mergestorm.ai/?utm_source=rainline&utm_medium=game&utm_campaign=built-by',
} as const;

export type MakerLink =
  | { readonly kind: 'tab' }
  | { readonly kind: 'arcade'; readonly open: (url: string) => boolean }
  | { readonly kind: 'none' };

export function makerLink(root: unknown, mode = ''): MakerLink {
  if (isPortalMode(mode)) return { kind: 'none' };
  const sdk: unknown = typeof root === 'object' && root !== null ? Reflect.get(root, ARCADE.global) : undefined;
  if (typeof sdk !== 'object' || sdk === null) return { kind: 'tab' };
  const open: unknown = Reflect.get(sdk, 'open');
  return typeof open === 'function' ? { kind: 'arcade', open: (url) => Reflect.apply(open, sdk, [url]) !== false } : { kind: 'none' };
}

export function createMakerCredit(link: MakerLink = makerLink(window, import.meta.env?.MODE)): HTMLElement {
  const credit: HTMLElement = make(link.kind === 'none' ? 'span' : 'a', 'maker');
  credit.setAttribute('id', MAKER.id);
  credit.append(MAKER.lead, make('b', '', MAKER.name));
  if (link.kind === 'none') return credit;
  credit.setAttribute('href', MAKER.href);
  credit.setAttribute('target', '_blank');
  credit.setAttribute('rel', 'noopener');
  if (isEmbeddedFrame(window)) {
    credit.addEventListener('pointerdown', (event) => event.stopPropagation());
    credit.addEventListener('keydown', (event) => { if (event.key === 'Enter') event.stopPropagation(); });
  }
  credit.addEventListener('click', (event) => {
    credit.blur();
    if (link.kind === 'arcade' && link.open(MAKER.href)) event.preventDefault();
  });
  return credit;
}
