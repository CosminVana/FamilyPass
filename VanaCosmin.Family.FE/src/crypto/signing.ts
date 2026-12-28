import { normalizeGuid } from './aad';
import { toHex, utf8Encode } from './codec';
import { getSodium } from './sodium';

const int = (value: number) => {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Invalid integer.');
  return value.toString(10);
};

export const selfSignatureMessage = (
  userId: string,
  accountKeyVersion: number,
  encPub: Uint8Array,
  sigPub: Uint8Array,
) =>
  `fam/v1/sig/keys/${normalizeGuid(userId)}/${int(accountKeyVersion)}/${toHex(encPub)}/${toHex(sigPub)}`;

export const grantSignatureMessage = (
  vaultId: string,
  vaultKeyVersion: number,
  recipientUserId: string,
  recipientEncPub: Uint8Array,
  sealed: Uint8Array,
) =>
  `fam/v1/sig/grant/${normalizeGuid(vaultId)}/${int(vaultKeyVersion)}/${normalizeGuid(recipientUserId)}/` +
  `${toHex(recipientEncPub)}/${toHex(blake2b256(sealed))}`;

export const fingerprintMessage = (userId: string, encPub: Uint8Array, sigPub: Uint8Array) =>
  `fam/v1/fp/${normalizeGuid(userId)}/${toHex(encPub)}/${toHex(sigPub)}`;

export function blake2b256(data: Uint8Array | string): Uint8Array {
  return getSodium().crypto_generichash(32, data, null);
}

export function sign(message: string, secretKey: Uint8Array): Uint8Array {
  return getSodium().crypto_sign_detached(utf8Encode(message), secretKey);
}

export function verifySelfSignature(
  userId: string,
  accountKeyVersion: number,
  encPub: Uint8Array,
  sigPub: Uint8Array,
  signature: Uint8Array,
): boolean {
  if (encPub.length !== 32 || sigPub.length !== 32 || signature.length !== 64) return false;
  try {
    return verify(
      signature,
      selfSignatureMessage(userId, accountKeyVersion, encPub, sigPub),
      sigPub,
    );
  } catch {
    return false;
  }
}

export function verify(signature: Uint8Array, message: string, publicKey: Uint8Array): boolean {
  try {
    return getSodium().crypto_sign_verify_detached(signature, utf8Encode(message), publicKey);
  } catch {
    return false;
  }
}

export function fingerprint(userId: string, encPub: Uint8Array, sigPub: Uint8Array): string {
  const hash = blake2b256(fingerprintMessage(userId, encPub, sigPub));
  const view = new DataView(hash.buffer, hash.byteOffset, hash.byteLength);
  const groups: string[] = [];
  for (let i = 0; i < 8; i++) {
    groups.push((view.getUint32(i * 4, false) % 100000).toString(10).padStart(5, '0'));
  }
  return groups.join(' ');
}
