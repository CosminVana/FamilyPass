import translation from '../locales/en/translation.json';

export const LICENSES_PATH = '/licenses.html';

export interface PackageLicense {
  name: string;
  version: string;
  identifier?: string;
  text?: string;
  notice?: string;
}

const EFF_WORD_LIST = {
  title: 'EFF large wordlist for passphrases (CC-BY-3.0-US)',
  text: [
    '© Electronic Frontier Foundation',
    'Source: https://www.eff.org/deeplinks/2016/07/new-wordlists-random-passphrases',
    'License: Creative Commons Attribution 3.0 United States, https://creativecommons.org/licenses/by/3.0/us/',
    'Changes: the dice numbers were removed.',
  ].join('\n'),
};

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (character) => ESCAPES[character]);

const packageEntry = ({ name, version, identifier, text, notice }: PackageLicense) => ({
  title: `${name} ${version}${identifier ? ` (${identifier})` : ''}`,
  text: [text, notice]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join('\n\n'),
});

export function licensesPage(packages: PackageLicense[]): string {
  const sections = [EFF_WORD_LIST, ...packages.map(packageEntry)].map(
    ({ title, text }) =>
      `<section><h2>${escapeHtml(title)}</h2>${text && `<pre>${escapeHtml(text)}</pre>`}</section>`,
  );
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<title>${escapeHtml(`${translation.licenses} – ${translation.appName}`)}</title>
<style>
body { max-width: 50rem; margin: 0 auto; padding: 1.5rem; font-family: system-ui, sans-serif; line-height: 1.5; }
h2 { margin-top: 2rem; font-size: 1.1rem; overflow-wrap: anywhere; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.85rem; }
</style>
</head>
<body>
<h1>${escapeHtml(translation.licenses)}</h1>
<p>${escapeHtml(translation.licensesIntro)}</p>
${sections.join('\n')}
</body>
</html>
`;
}
