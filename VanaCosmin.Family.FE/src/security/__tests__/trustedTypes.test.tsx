import createCache from '@emotion/cache';
import { CacheProvider } from '@emotion/react';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { i18next } from '~/localization';
import { Login } from '~/scenes/Login';
import { setupStore } from '~/store';
import { appTheme } from '~/theme';

const TRUSTED_TYPES_CSP = "require-trusted-types-for 'script'";

const createEnforcingFrame = async () => {
  const iframe = document.createElement('iframe');
  iframe.srcdoc = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${TRUSTED_TYPES_CSP}"></head><body><div id="root"></div></body></html>`;
  const loaded = new Promise((resolve) => iframe.addEventListener('load', resolve, { once: true }));
  document.body.appendChild(iframe);
  await loaded;
  return iframe;
};

describe('Trusted Types', () => {
  it('the app renders with MUI and Emotion without Trusted Types violations', async () => {
    const iframe = await createEnforcingFrame();
    const frameDocument = iframe.contentDocument!;
    const violations: string[] = [];
    frameDocument.addEventListener('securitypolicyviolation', (event) =>
      violations.push(`${event.violatedDirective}: ${event.sample}`),
    );

    const root = createRoot(frameDocument.getElementById('root')!);
    await act(async () => {
      root.render(
        <CacheProvider value={createCache({ key: 'tt', container: frameDocument.head })}>
          <Provider store={setupStore({ auth: { status: 'signedOut' } })}>
            <I18nextProvider i18n={i18next}>
              <ThemeProvider theme={appTheme}>
                <CssBaseline />
                <MemoryRouter initialEntries={['/login']}>
                  <Login />
                </MemoryRouter>
              </ThemeProvider>
            </I18nextProvider>
          </Provider>
        </CacheProvider>,
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    expect(frameDocument.querySelector('h1')?.textContent).toBe('Sign in');
    expect(frameDocument.head.querySelectorAll('style[data-emotion]').length).toBeGreaterThan(0);
    expect(violations).toEqual([]);

    expect(() => {
      frameDocument.body.innerHTML = '<b>raw html</b>';
    }).toThrow(/TrustedHTML/);

    act(() => root.unmount());
    iframe.remove();
  });
});
