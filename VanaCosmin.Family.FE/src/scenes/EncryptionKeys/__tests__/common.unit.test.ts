import { describe, expect, it } from 'vitest';

import type { PinnedContact } from '~/crypto';

import { keyDetails, pinnedRows, removePin } from '../common';

const pin = (overrides: Partial<PinnedContact>): PinnedContact => ({
  fingerprint: '11111 22222 33333 44444 55555 66666 77777 88888',
  trust: 'tofu',
  pinnedAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

describe('pinnedRows', () => {
  it('lists blocked people first, then by label, falling back to the user ID', () => {
    const rows = pinnedRows(
      new Map([
        [
          'u1',
          pin({ email: 'zoe@example.com', trust: 'verified', verifiedAt: '2026-02-02T00:00:00Z' }),
        ],
        ['u2', pin({ email: 'adam@example.com' })],
        ['u3', pin({ trust: 'rejected' })],
      ]),
    );

    expect(rows.map((r) => r.label)).toEqual(['u3', 'adam@example.com', 'zoe@example.com']);
    expect(rows[2]).toMatchObject({ trust: 'verified', since: '2026-02-02T00:00:00Z' });
    expect(rows[1].since).toBe('2026-01-01T00:00:00Z');
  });
});

describe('removePin', () => {
  it('drops only that person', () => {
    const draft = new Map([
      ['u1', pin({})],
      ['u2', pin({})],
    ]);

    removePin('u1')(draft);

    expect([...draft.keys()]).toEqual(['u2']);
  });
});

describe('keyDetails', () => {
  it('shows the creation date, version and the memory in MiB', () => {
    expect(
      keyDetails({
        accountKeyVersion: 3,
        accountKeyCreatedAt: '2026-05-01T10:00:00Z',
        masterPasswordVersion: 5,
        kdfMemoryKiB: 65536,
        kdfIterations: 3,
      }),
    ).toEqual({
      accountKeyVersion: 3,
      createdAt: '2026-05-01T10:00:00Z',
      masterPasswordVersion: 5,
      memoryMiB: 64,
      iterations: 3,
    });
  });
});
