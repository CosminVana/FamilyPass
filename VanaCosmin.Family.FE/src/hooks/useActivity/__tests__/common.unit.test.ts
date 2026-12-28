import { describe, expect, it } from 'vitest';

import type { ActivityEntryResponse } from '~/store';

import { type ActivityContext, appendPage, describeEntry, groupByDay, nextStep } from '../common';

const ME = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
const ANA = '11111111-2222-4333-8444-555555555555';
const VAULT = '66666666-7777-4888-8999-aaaaaaaaaaaa';
const ITEM = '22222222-3333-4444-8555-666666666666';

const entry = (overrides: Partial<ActivityEntryResponse>): ActivityEntryResponse => ({
  id: crypto.randomUUID(),
  action: 'ItemUpdated',
  category: 'Items',
  timestamp: '2026-06-15T10:00:00Z',
  actorUserId: ANA,
  actorName: 'Ana',
  targetType: 'Item',
  targetId: ITEM,
  vaultId: VAULT,
  subjectUserId: null,
  subjectName: null,
  details: null,
  ipAddress: null,
  userAgent: null,
  hidden: false,
  ...overrides,
});

const context = (known: { vault?: string | null; item?: string } = {}): ActivityContext => ({
  viewerId: ME.toUpperCase(),
  vaultName: (id) => (id === VAULT && 'vault' in known ? known.vault : undefined),
  itemTitle: (id) => (id === ITEM ? known.item : undefined),
  labels: {
    you: 'You',
    someone: 'Someone',
    aVault: 'a vault',
    aFamilyVault: 'a family vault',
    anItem: 'an item',
    deletedItem: 'an item that was deleted',
    unnamedVault: 'Unnamed vault',
  },
});

describe('describeEntry', () => {
  it('names the vault and item from this device', () => {
    const described = describeEntry(entry({}), context({ vault: 'Kids', item: 'Netflix' }));
    expect(described.key).toBe('activity_ItemUpdated');
    expect(described.values).toMatchObject({ actor: 'Ana', vault: 'Kids', item: 'Netflix' });
    expect(described.tone).toBe('neutral');
  });

  it('calls an item this device no longer has "an item that was deleted"', () => {
    expect(describeEntry(entry({}), context({ vault: 'Kids' })).values.item).toBe(
      'an item that was deleted',
    );
  });

  it('uses generic labels for hidden entries, whatever this device knows', () => {
    const hidden = entry({ hidden: true, targetId: null, vaultId: null });
    const values = describeEntry(hidden, context({ vault: 'Kids', item: 'Netflix' })).values;
    expect(values.vault).toBe('a family vault');
    expect(values.item).toBe('an item');
  });

  it('says "You" for the viewer, whatever the case of the ID', () => {
    const mine = entry({
      action: 'VaultMemberInvited',
      targetType: 'Vault',
      actorUserId: ME,
      subjectUserId: ANA,
      subjectName: null,
    });
    const values = describeEntry(mine, context({ vault: null })).values;
    expect(values.actor).toBe('You');
    expect(values.subject).toBe('Someone');
    expect(values.vault).toBe('Unnamed vault');
  });

  it('reads the device name, permission and role from the details', () => {
    const signIn = entry({
      action: 'NewDeviceLogin',
      targetType: 'Session',
      details: { deviceName: 'Laptop' },
    });
    const described = describeEntry(signIn, context());
    expect(described.values.device).toBe('Laptop');
    expect(described.tone).toBe('warning');
    expect(described.nextStep?.to).toBe('/settings/devices');
  });
});

describe('nextStep ("Wasn\'t you?")', () => {
  it('leads auth-key failures to the login password and password changes to the master password', () => {
    expect(nextStep(entry({ action: 'AuthKeyFailed' }))?.to).toBe('/unlock/change-login-password');
    expect(nextStep(entry({ action: 'LoginPasswordChanged' }))?.to).toBe(
      '/settings/master-password',
    );
    expect(nextStep(entry({ action: 'SignInFailed' }))?.to).toBe('/settings/devices');
    expect(nextStep(entry({ action: 'ItemUpdated' }))).toBeUndefined();
  });
});

describe('groupByDay and appendPage', () => {
  it('groups by local day, keeping the order', () => {
    const a = entry({ timestamp: '2026-06-15T12:00:00' });
    const b = entry({ timestamp: '2026-06-15T08:00:00' });
    const c = entry({ timestamp: '2026-06-14T20:00:00' });
    expect(groupByDay([a, b, c])).toEqual([
      { day: '2026-06-15', entries: [a, b] },
      { day: '2026-06-14', entries: [c] },
    ]);
  });

  it('appends an older page without repeating entries', () => {
    const a = entry({});
    const b = entry({});
    expect(appendPage([a], [a, b]).map((e) => e.id)).toEqual([a.id, b.id]);
  });
});
