import { CssBaseline, ThemeProvider } from '@mui/material';
import { LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { setupListeners } from '@reduxjs/toolkit/query';
import { render, type RenderOptions } from '@testing-library/react';
import { type PropsWithChildren, type ReactElement, type ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Provider } from 'react-redux';
import { createMemoryRouter, parsePath, Route, RouterProvider, Routes } from 'react-router';

import { i18next } from '~/localization';
import { openLink } from '~/security/linkValues';
import { type AppStore, type RootState, setupStore } from '~/store';
import { appTheme } from '~/theme';

import { setupUser } from './user';

export type TestRoute = { path: string; element: ReactNode };

export interface ExtendedRenderOptions extends Omit<RenderOptions, 'queries' | 'wrapper'> {
  route?: string;
  routes?: TestRoute[];
  withRouter?: boolean;
  preloadedState?: Partial<RootState>;
  store?: AppStore;
}

const withoutLinkValues = (route: string): string => {
  const { pathname = '/', search = '', hash = '' } = parsePath(route);
  return openLink({ pathname, hash }) ? `${pathname}${search}` : route;
};

export const renderWithProviders = (
  ui: ReactElement,
  {
    route = '/',
    routes = [],
    withRouter = true,
    preloadedState = {},
    store = setupStore(preloadedState),
    ...renderOptions
  }: ExtendedRenderOptions = {},
) => {
  setupListeners(store.dispatch);

  const content = withRouter ? (
    <RouterProvider
      router={createMemoryRouter(
        [
          {
            path: '*',
            element: (
              <Routes>
                {routes.map((r) => (
                  <Route key={r.path} path={r.path} element={r.element} />
                ))}
                <Route path="*" element={ui} />
              </Routes>
            ),
          },
        ],
        { initialEntries: [withoutLinkValues(route)] },
      )}
    />
  ) : (
    ui
  );

  function Wrapper({ children }: PropsWithChildren) {
    return (
      <Provider store={store}>
        <I18nextProvider i18n={i18next}>
          <ThemeProvider theme={appTheme}>
            <CssBaseline>
              <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="en-gb">
                {children}
              </LocalizationProvider>
            </CssBaseline>
          </ThemeProvider>
        </I18nextProvider>
      </Provider>
    );
  }

  return {
    store,
    user: setupUser(),
    ...render(content, { wrapper: Wrapper, ...renderOptions }),
  };
};
