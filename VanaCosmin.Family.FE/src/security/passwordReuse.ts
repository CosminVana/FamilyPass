const TRAILING_DIGITS_AND_SYMBOLS = /[^\p{L}]+$/u;

export function normalizeForReuseCheck(password: string): string {
  return password
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(TRAILING_DIGITS_AND_SYMBOLS, '');
}

export function isPasswordReuse(masterPassword: string, loginPassword: string): boolean {
  if (!masterPassword || !loginPassword) return false;
  if (masterPassword === loginPassword) return true;
  const master = normalizeForReuseCheck(masterPassword);
  return master.length > 0 && master === normalizeForReuseCheck(loginPassword);
}

export function reuseCandidates(loginPassword: string): string[] {
  const typed = loginPassword.normalize('NFKC');
  const stripped = typed.replace(TRAILING_DIGITS_AND_SYMBOLS, '');
  return [
    ...new Set([
      loginPassword,
      typed.toLocaleLowerCase('en-US'),
      stripped,
      stripped.toLocaleLowerCase('en-US'),
    ]),
  ].filter((candidate) => candidate.length > 0);
}
