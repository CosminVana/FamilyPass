import { normalizeGuid } from './aad';
import { fromBase64, toBase64, toHex } from './codec';
import type { RosterStep, VaultRoster } from './documents';
import { blake2b256, fingerprint, verify } from './signing';

export const MAX_ROSTER_STEPS = 20;

export interface RosterPlace {
  vaultId: string;
  keyVersion: number;
  rosterVersion: number;
}

export interface RosterSigner {
  readonly userId: string;
  readonly encPublicKey: Uint8Array;
  readonly sigPublicKey: Uint8Array;
  sign(message: string): Uint8Array;
}

export interface RosterHistory {
  previous: string;
  steps: RosterStep[];
}

export interface AcceptedRoster {
  rosterVersion: number;
  rosterHash: string;
  managers: Record<string, string>;
}

export type RosterRefusal = 'unsigned' | 'badSignature' | 'unknownSigner' | 'forked';

export type RosterCheck =
  | { status: 'signed'; history: RosterHistory; managers: Record<string, string> }
  | { status: 'refused'; reason: RosterRefusal };

type Members = readonly VaultRoster['members'][number][];
type Removed = NonNullable<VaultRoster['removed']>;

export const managersOf = (members: Members): Record<string, string> =>
  Object.fromEntries(
    members
      .filter((member) => member.permission === 'manage')
      .map((member) => [normalizeGuid(member.userId), member.fingerprint]),
  );

const hashOf = (value: unknown) => toHex(blake2b256(JSON.stringify(value)));

const contentHash = (members: Members, removed: Readonly<Removed>) =>
  hashOf([
    members.map((member) => [
      normalizeGuid(member.userId),
      member.permission,
      member.fingerprint,
      member.expiresAt ?? null,
    ]),
    removed.map((entry) => [normalizeGuid(entry.userId), entry.keyVersion]),
  ]);

const managersHash = (managers: Record<string, string>) =>
  hashOf(Object.entries(managers).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

const stepMessage = (vaultId: string, step: Omit<RosterStep, 'signature'>) =>
  [
    'fam/v1/sig/roster',
    normalizeGuid(vaultId),
    step.keyVersion,
    step.rosterVersion,
    normalizeGuid(step.by),
    managersHash(step.managers),
    step.content,
    step.previous ?? 'none',
  ].join('/');

const stepHash = (vaultId: string, step: RosterStep) =>
  toHex(blake2b256(stepMessage(vaultId, step)));

function historyAfter(vaultId: string, step: RosterStep, steps: readonly RosterStep[]) {
  const last = steps.at(-1);
  const sameManagers = last && managersHash(last.managers) === managersHash(step.managers);
  return {
    previous: stepHash(vaultId, step),
    steps: sameManagers ? [...steps] : [...steps, step].slice(-MAX_ROSTER_STEPS),
  };
}

export function signRoster(
  { vaultId, keyVersion, rosterVersion }: RosterPlace,
  members: Members,
  removed: Readonly<Removed>,
  signer: RosterSigner,
  before?: RosterHistory,
): { document: VaultRoster; history: RosterHistory } {
  const unsigned = {
    by: normalizeGuid(signer.userId),
    encPublicKey: toBase64(signer.encPublicKey),
    sigPublicKey: toBase64(signer.sigPublicKey),
    keyVersion,
    rosterVersion,
    managers: managersOf(members),
    content: contentHash(members, removed),
    previous: before?.previous ?? null,
  };
  const step: RosterStep = {
    ...unsigned,
    signature: toBase64(signer.sign(stepMessage(vaultId, unsigned))),
  };
  const steps = before?.steps ?? [];
  const { by, encPublicKey, sigPublicKey, previous, signature } = step;
  return {
    document: {
      members: [...members],
      ...(removed.length > 0 ? { removed: [...removed] } : {}),
      proof: { by, encPublicKey, sigPublicKey, previous, signature, steps: [...steps] },
    },
    history: historyAfter(vaultId, step, steps),
  };
}

function signerFingerprint(vaultId: string, step: RosterStep): string | undefined {
  try {
    const sigPublicKey = fromBase64(step.sigPublicKey);
    const encPublicKey = fromBase64(step.encPublicKey);
    if (sigPublicKey.length !== 32 || encPublicKey.length !== 32) return undefined;
    return verify(fromBase64(step.signature), stepMessage(vaultId, step), sigPublicKey)
      ? fingerprint(step.by, encPublicKey, sigPublicKey)
      : undefined;
  } catch {
    return undefined;
  }
}

function follow(
  vaultId: string,
  from: AcceptedRoster,
  steps: readonly RosterStep[],
): RosterRefusal | undefined {
  let last = from;
  for (const step of steps) {
    const signer = signerFingerprint(vaultId, step);
    if (!signer) return 'badSignature';
    if (step.rosterVersion <= last.rosterVersion) return 'forked';
    if (last.managers[normalizeGuid(step.by)] !== signer) return 'unknownSigner';
    if (step.rosterVersion === last.rosterVersion + 1 && step.previous !== last.rosterHash)
      return 'forked';
    last = trust(vaultId, step);
  }
  return undefined;
}

const trust = (vaultId: string, step: RosterStep): AcceptedRoster => ({
  rosterVersion: step.rosterVersion,
  rosterHash: stepHash(vaultId, step),
  managers: step.managers,
});

function refusalOf(
  vaultId: string,
  current: RosterStep,
  steps: readonly RosterStep[],
  accepted: AcceptedRoster | undefined,
): RosterRefusal | undefined {
  if (!signerFingerprint(vaultId, current)) return 'badSignature';

  if (accepted) {
    if (current.rosterVersion === accepted.rosterVersion)
      return stepHash(vaultId, current) === accepted.rosterHash ? undefined : 'forked';
    const direct = follow(vaultId, accepted, [current]);
    if (direct !== 'unknownSigner') return direct;
    const newer = steps.filter((step) => step.rosterVersion > accepted.rosterVersion);
    return follow(vaultId, accepted, [...newer, current]);
  }

  if (steps.length === 0)
    return normalizeGuid(current.by) in current.managers ? undefined : 'unknownSigner';
  if (!signerFingerprint(vaultId, steps[0])) return 'badSignature';
  return follow(vaultId, trust(vaultId, steps[0]), [...steps.slice(1), current]);
}

export function checkRoster(
  { vaultId, keyVersion, rosterVersion }: RosterPlace,
  { members, removed = [], proof }: VaultRoster,
  accepted?: AcceptedRoster,
): RosterCheck {
  if (!proof) return { status: 'refused', reason: 'unsigned' };

  const { steps, ...signed } = proof;
  const managers = managersOf(members);
  const current: RosterStep = {
    ...signed,
    keyVersion,
    rosterVersion,
    managers,
    content: contentHash(members, removed),
  };
  const reason = refusalOf(vaultId, current, steps, accepted);
  if (reason) return { status: 'refused', reason };
  return { status: 'signed', history: historyAfter(vaultId, current, steps), managers };
}

export const isRosterSigner = ({ proof }: VaultRoster, userId: string, print: string) => {
  if (!proof || normalizeGuid(proof.by) !== normalizeGuid(userId)) return false;
  try {
    return (
      fingerprint(proof.by, fromBase64(proof.encPublicKey), fromBase64(proof.sigPublicKey)) ===
      print
    );
  } catch {
    return false;
  }
};
