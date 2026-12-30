import { describe, expect, it } from 'vitest';

import { isOlderThanSeen, withAcceptedRevision, withNewRevisions } from '../seenItems';

const ONE = '5a5a5a5a-0000-4000-8000-000000000001';
const TWO = '5a5a5a5a-0000-4000-8000-000000000002';
const THREE = '5a5a5a5a-0000-4000-8000-000000000003';
const NOTHING = new Map();

describe('seen items', () => {
  it('remembers only a higher version, and nothing for items that were never edited', () => {
    const seen = withNewRevisions(NOTHING, [
      { id: ONE.toUpperCase(), revision: 4 },
      { id: TWO, revision: 1 },
    ])!;

    expect(seen).toEqual(new Map([[ONE, { revision: 4 }]]));
    expect(withNewRevisions(seen, [{ id: ONE, revision: 3 }])).toBeUndefined();
    expect(isOlderThanSeen(seen, { id: ONE.toUpperCase(), revision: 3 })).toBe(true);
    expect(isOlderThanSeen(seen, { id: ONE, revision: 4 })).toBe(false);
    expect(isOlderThanSeen(seen, { id: TWO, revision: 1 })).toBe(false);
  });

  it('accepts an older version once, and still notices a version older than that', () => {
    const seen = new Map([[ONE, { revision: 6 }]]);

    const accepted = withAcceptedRevision(seen, { id: ONE, revision: 3 })!;

    expect(isOlderThanSeen(accepted, { id: ONE, revision: 3 })).toBe(false);
    expect(isOlderThanSeen(accepted, { id: ONE, revision: 2 })).toBe(true);
    expect(withAcceptedRevision(accepted, { id: ONE, revision: 3 })).toBeUndefined();
    expect(withNewRevisions(accepted, [{ id: ONE, revision: 4 }])).toEqual(
      new Map([[ONE, { revision: 4, accepted: 1 }]]),
    );
  });

  it('forgets only items that are no longer listed when the memory is full', () => {
    const full = new Map([
      [ONE, { revision: 2 }],
      [TWO, { revision: 2 }],
    ]);
    const added = { id: THREE, revision: 2 };

    expect([...withNewRevisions(full, [{ id: ONE, revision: 2 }, added], 2)!.keys()]).toEqual([
      ONE,
      THREE,
    ]);
    expect(
      withNewRevisions(full, [{ id: ONE, revision: 2 }, { id: TWO, revision: 2 }, added], 2),
    ).toBeUndefined();
  });
});
