import { accountUrl, gameUrl, profileUrl, userInitials, type OwaUser } from '../portal/owa-account.ts';

export interface AccountMenuLink {
  readonly label: string;
  readonly href: string;
}

export function accountDisplayLabel(user: OwaUser): string {
  return user.handle ? `@${user.handle}` : user.name;
}

export function accountInitials(user: OwaUser): string {
  return userInitials(user.name);
}

export function accountMenuLinks(user: OwaUser): AccountMenuLink[] {
  const links: AccountMenuLink[] = [{ label: 'Leaderboard & game page', href: gameUrl() }];
  if (user.handle) links.push({ label: 'Player profile', href: profileUrl(user.handle) });
  links.push({ label: 'Account settings', href: accountUrl() });
  return links;
}
