const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

export function findCryptoViolations(sources: Record<string, string>): string[] {
  const violations: string[] = [];
  for (const [file, raw] of Object.entries(sources)) {
    const source = stripComments(raw);
    const isTest = file.startsWith('/src/test/') || file.includes('/__tests__/');
    const inCrypto = file.startsWith('/src/crypto/');
    if (
      !inCrypto &&
      !isTest &&
      /from\s+['"]libsodium-wrappers-sumo['"]|import\(\s*['"]libsodium-wrappers-sumo['"]/.test(
        source,
      )
    ) {
      violations.push(`${file}: libsodium import outside src/crypto/`);
    }
    if (!inCrypto && !isTest && /\bopenVaultKey\b/.test(source)) {
      violations.push(`${file}: openVaultKey outside src/crypto/`);
    }
    if (!file.startsWith('/src/test/cryptoGuard') && /\bMath\s*\.\s*random\b/.test(source)) {
      violations.push(`${file}: Math.random`);
    }
  }
  return violations;
}
