export type ContactsProblem = 'missing' | 'outdated' | 'unreadable';

export class ContactsError extends Error {
  readonly reason: ContactsProblem | 'conflict' | 'locked' | 'keysChanged';

  constructor(reason: ContactsError['reason']) {
    super(`Contacts ${reason}.`);
    this.name = 'ContactsError';
    this.reason = reason;
  }
}

export function contactsProblemOf(error: unknown): ContactsProblem | undefined {
  if (!(error instanceof ContactsError)) return undefined;
  const { reason } = error;
  return reason === 'missing' || reason === 'outdated' || reason === 'unreadable'
    ? reason
    : undefined;
}
