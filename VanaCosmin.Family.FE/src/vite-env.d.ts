/// <reference types="vite/client" />
/// <reference types="vitest" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL: string;
  readonly VITE_API_PROXY_TARGET: string;
  readonly VITE_API_MOCK_ENABLE: string;
  readonly VITE_OPERATOR_NAME?: string;
  readonly VITE_OPERATOR_CONTACT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
