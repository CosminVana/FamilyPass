interface TrustedScriptUrlPolicy {
  createScriptURL(input: string): unknown;
}

interface TrustedTypePolicyFactory {
  createPolicy(
    name: string,
    rules: { createScriptURL: (input: string) => string },
  ): TrustedScriptUrlPolicy;
}

export const WORKER_URL_POLICY_NAME = 'family-vault-worker-url';

let workerUrlPolicy: TrustedScriptUrlPolicy | undefined;

export function assertSameOriginScriptUrl(input: string): string {
  const url = new URL(input, self.location.href);
  if (url.origin !== self.location.origin || url.protocol !== self.location.protocol) {
    throw new TypeError('Only same-origin worker scripts are allowed.');
  }
  return url.href;
}

export function trustedWorkerUrl(input: string): string {
  const factory = (globalThis as { trustedTypes?: TrustedTypePolicyFactory }).trustedTypes;
  if (!factory) return assertSameOriginScriptUrl(input);

  workerUrlPolicy ??= factory.createPolicy(WORKER_URL_POLICY_NAME, {
    createScriptURL: assertSameOriginScriptUrl,
  });
  return workerUrlPolicy.createScriptURL(input) as string;
}
