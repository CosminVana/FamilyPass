import { describe, expect, it } from 'vitest';

import type { VaultResponse } from '~/store/api';

import { noteAccountRotated, planAccountRotation, takeAccountRotatedNotice } from '../plan';

const vault = (
  id: string,
  permission: 'View' | 'Edit' | 'Manage',
  status: 'Active' | 'PendingKey' | 'Invited' = 'Active',
  expiresAt: string | null = null,
) => ({ id, membership: { permission, status, expiresAt, keyVersion: 1 } }) as VaultResponse;

describe('planAccountRotation', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');

  it('rotates the vaults the user manages and re-wraps the others', () => {
    const plan = planAccountRotation(
      [vault('a', 'Manage'), vault('b', 'Edit'), vault('c', 'View')],
      now,
    );

    expect(plan.managed.map((v) => v.id)).toEqual(['a']);
    expect(plan.others.map((v) => v.id)).toEqual(['b', 'c']);
  });

  it('leaves out vaults without a key and memberships that ended', () => {
    const plan = planAccountRotation(
      [
        vault('invited', 'Edit', 'Invited'),
        vault('waiting', 'Manage', 'PendingKey'),
        vault('expired', 'View', 'Active', '2026-12-24T11:59:00Z'),
        vault('later', 'View', 'Active', '2026-12-25T00:00:00Z'),
      ],
      now,
    );

    expect(plan.managed).toEqual([]);
    expect(plan.others.map((v) => v.id)).toEqual(['later']);
  });
});

describe('rotation notice', () => {
  it('is read once', () => {
    expect(takeAccountRotatedNotice()).toBe(false);
    noteAccountRotated();
    expect(takeAccountRotatedNotice()).toBe(true);
    expect(takeAccountRotatedNotice()).toBe(false);
  });
});
