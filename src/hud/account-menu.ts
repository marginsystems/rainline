import {
  fetchOwaUser,
  isStandaloneSubdomain,
  signInUrl,
  signOutOwa,
  type OwaUser,
} from '../portal/owa-account.ts';
import { accountDisplayLabel, accountInitials, accountMenuLinks } from './account-menu-model.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface AccountMenu {
  readonly element: HTMLElement;
  close(): void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  if (text) el.textContent = text;
  return el;
}

function owaMark(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'owa-mark');
  const outer = document.createElementNS(SVG_NS, 'rect');
  outer.setAttribute('x', '3');
  outer.setAttribute('y', '5');
  outer.setAttribute('width', '18');
  outer.setAttribute('height', '14');
  outer.setAttribute('rx', '3');
  outer.setAttribute('fill', 'none');
  outer.setAttribute('stroke', 'currentColor');
  outer.setAttribute('stroke-width', '2');
  const play = document.createElementNS(SVG_NS, 'path');
  play.setAttribute('d', 'M10 9.5L15 12L10 14.5Z');
  play.setAttribute('fill', 'currentColor');
  svg.append(outer, play);
  return svg;
}

function chevronIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'owa-chevron');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M4.5 6.25L8 9.75L11.5 6.25');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.75');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

function avatarBox(user: OwaUser, large: boolean): HTMLElement {
  const box = make('span', large ? 'owa-avatar owa-avatar-lg' : 'owa-avatar');
  const fallback = (): void => {
    box.replaceChildren();
    box.textContent = accountInitials(user);
    box.classList.add('fallback');
  };
  if (user.avatarUrl) {
    const img = document.createElement('img');
    img.src = user.avatarUrl;
    img.alt = user.name;
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', fallback, { once: true });
    box.append(img);
  } else {
    fallback();
  }
  return box;
}

export function createAccountMenu(onNotice: (text: string, tone: 'good' | 'bad') => void): AccountMenu | null {
  if (!isStandaloneSubdomain(window)) return null;

  const root = make('div', 'owa-account');
  root.dataset['state'] = 'loading';
  let open = false;
  let currentUser: OwaUser | null = null;

  const trigger = make('button', 'owa-account-chip');
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');

  const signInLink = make('a', 'owa-account-chip owa-signin-link');
  signInLink.href = signInUrl(window.location.href);
  signInLink.append(owaMark(), make('span', 'owa-chip-label', 'Sign in'));

  const dropdown = make('div', 'owa-account-menu');
  dropdown.setAttribute('role', 'menu');

  const setOpen = (next: boolean): void => {
    open = next && currentUser !== null;
    root.classList.toggle('open', open);
    trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  const renderUser = (user: OwaUser | null): void => {
    currentUser = user;
    setOpen(false);
    if (!user) {
      root.dataset['state'] = 'signed-out';
      signInLink.href = signInUrl(window.location.href);
      root.replaceChildren(signInLink);
      return;
    }
    root.dataset['state'] = 'signed-in';
    trigger.replaceChildren(
      owaMark(),
      avatarBox(user, false),
      make('span', 'owa-chip-label', accountDisplayLabel(user)),
      chevronIcon(),
    );

    const header = make('div', 'owa-menu-head');
    const meta = make('div', 'owa-menu-meta');
    meta.append(
      make('div', 'owa-menu-name', user.name),
      make('div', 'owa-menu-handle', user.handle ? `@${user.handle}` : 'Open Web Arcade'),
    );
    header.append(avatarBox(user, true), meta);

    const status = make('div', 'owa-menu-status');
    status.append(make('span', 'owa-status-dot'), make('span', '', 'Linked to Open Web Arcade · Scores & multiplayer active'));

    const nav = make('div', 'owa-menu-links');
    for (const item of accountMenuLinks(user)) {
      const link = make('a', 'owa-menu-item', item.label);
      link.href = item.href;
      link.target = '_blank';
      link.rel = 'noopener';
      link.setAttribute('role', 'menuitem');
      nav.append(link);
    }

    const signOutButton = make('button', 'owa-menu-item owa-menu-signout', 'Sign out');
    signOutButton.type = 'button';
    signOutButton.setAttribute('role', 'menuitem');
    signOutButton.addEventListener('click', () => {
      signOutButton.disabled = true;
      void signOutOwa().then((ok) => {
        if (ok) {
          renderUser(null);
          onNotice('Signed out of Open Web Arcade', 'good');
        } else {
          signOutButton.disabled = false;
          onNotice('Could not sign out right now', 'bad');
        }
      });
    });

    dropdown.replaceChildren(header, status, nav, signOutButton);
    root.replaceChildren(trigger, dropdown);
  };

  trigger.addEventListener('click', (event) => {
    event.stopPropagation();
    trigger.blur();
    setOpen(!open);
  });

  window.addEventListener('pointerdown', (event) => {
    if (!open) return;
    if (event.target instanceof Node && root.contains(event.target)) return;
    setOpen(false);
  });

  window.addEventListener('keydown', (event) => {
    if (open && event.code === 'Escape') setOpen(false);
  });

  void fetchOwaUser().then(renderUser, () => undefined);

  return {
    element: root,
    close() {
      setOpen(false);
    },
  };
}
