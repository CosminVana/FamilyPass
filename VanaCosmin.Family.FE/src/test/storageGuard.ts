const STORAGE_API = /\b(localStorage|sessionStorage|indexedDB)\b/;

export const STORAGE_ALLOW_LIST: Record<string, string> = {
  '/src/hooks/useContacts/seenContacts.ts':
    'The version number of the contacts, which is not secret.',
};

const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

export const findStorageUsages = (
  sources: Record<string, string>,
  allowList: Record<string, string> = STORAGE_ALLOW_LIST,
) =>
  Object.entries(sources)
    .filter(
      ([path]) =>
        !path.startsWith('/src/test/') && !path.includes('/__tests__/') && !(path in allowList),
    )
    .filter(([, source]) => STORAGE_API.test(stripComments(source)))
    .map(([path]) => path);
