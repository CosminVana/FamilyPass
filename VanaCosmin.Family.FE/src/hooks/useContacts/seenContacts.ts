const storageKey = (userId: string) => `contacts-version/${userId}`;

export function seenContactsVersion(userId: string): number {
  try {
    const stored = Number(localStorage.getItem(storageKey(userId)));
    return Number.isSafeInteger(stored) && stored > 0 ? stored : 0;
  } catch {
    return 0;
  }
}

export function rememberContactsVersion(userId: string, version: number): void {
  if (version <= seenContactsVersion(userId)) return;
  try {
    localStorage.setItem(storageKey(userId), String(version));
  } catch {}
}
