import { describe, expect, it } from 'vitest';

import wordListReadme from '../../crypto/wordlist/README.md?raw';
import { licensesPage } from '../licensesPage';

describe('licensesPage', () => {
  it('credits the EFF word list with its author, source, license and changes', () => {
    const page = licensesPage([]);

    expect(page).toContain('© Electronic Frontier Foundation');
    expect(page).toContain('the dice numbers were removed');
    for (const [, url] of wordListReadme.matchAll(/\]\((https:[^)]+)\)/g))
      expect(page).toContain(url);
  });

  it('shows the name, version, license and notice of every package', () => {
    const page = licensesPage([
      { name: 'one', version: '1.2.3', identifier: 'MIT', text: 'Copyright One\n' },
      { name: 'two', version: '2.0.0', text: 'Copyright Two', notice: 'Data by Three' },
    ]);

    expect(page).toContain('<h2>one 1.2.3 (MIT)</h2><pre>Copyright One</pre>');
    expect(page).toContain('<h2>two 2.0.0</h2><pre>Copyright Two\n\nData by Three</pre>');
  });

  it('leaves out the text of a package that ships none', () => {
    expect(licensesPage([{ name: 'one', version: '1.0.0', identifier: 'MIT' }])).toContain(
      '<section><h2>one 1.0.0 (MIT)</h2></section>',
    );
  });

  it('escapes what packages write', () => {
    const page = licensesPage([
      { name: '<b>', version: '1', text: 'Ana <ana@example.com> & "co"<script>' },
    ]);

    expect(page).toContain('&lt;b&gt; 1');
    expect(page).toContain('Ana &lt;ana@example.com&gt; &amp; &quot;co&quot;&lt;script&gt;');
    expect(page).not.toContain('<script');
  });
});
