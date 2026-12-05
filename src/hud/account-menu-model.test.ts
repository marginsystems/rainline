import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountDisplayLabel, accountInitials, accountMenuLinks } from './account-menu-model.ts';

test('accountMenuModel formats handles, initials, and Open Web Arcade links cleanly', () => {
  const withHandle = { name: 'Marat A', handle: 'marginsystems', avatarUrl: 'https://avatars.githubusercontent.com/u/1?v=4' };
  assert.equal(accountDisplayLabel(withHandle), '@marginsystems');
  assert.equal(accountInitials(withHandle), 'MA');
  assert.deepEqual(
    accountMenuLinks(withHandle).map((link) => link.href),
    [
      'https://openwebarcade.com/games/rainline',
      'https://openwebarcade.com/u/marginsystems',
      'https://openwebarcade.com/account',
    ],
  );

  const withoutHandle = { name: 'Racer', handle: null, avatarUrl: null };
  assert.equal(accountDisplayLabel(withoutHandle), 'Racer');
  assert.equal(accountInitials(withoutHandle), 'RA');
  assert.equal(accountMenuLinks(withoutHandle).length, 2);
});
