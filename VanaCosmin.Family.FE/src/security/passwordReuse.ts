const UP_TO_LAST_LETTER = /^.*\p{L}/su;

const withoutTrailingDigitsAndSymbols = (password: string) =>
  UP_TO_LAST_LETTER.exec(password)?.[0] ?? '';

export function normalizeForReuseCheck(password: string): string {
  return withoutTrailingDigitsAndSymbols(password.normalize('NFKC').toLocaleLowerCase('en-US'));
}

export function isPasswordReuse(masterPassword: string, loginPassword: string): boolean {
  if (!masterPassword || !loginPassword) return false;
  if (masterPassword === loginPassword) return true;
  const master = normalizeForReuseCheck(masterPassword);
  return master.length > 0 && master === normalizeForReuseCheck(loginPassword);
}

export function reuseCandidates(loginPassword: string): string[] {
  const typed = loginPassword.normalize('NFKC');
  const stripped = withoutTrailingDigitsAndSymbols(typed);
  return [
    ...new Set([
      loginPassword,
      typed.toLocaleLowerCase('en-US'),
      stripped,
      stripped.toLocaleLowerCase('en-US'),
    ]),
  ].filter((candidate) => candidate.length > 0);
}
