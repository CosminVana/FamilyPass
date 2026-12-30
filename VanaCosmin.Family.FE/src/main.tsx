import './security/zodConfig';
import '@fontsource/roboto/300.css';
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/500.css';
import '@fontsource/roboto/700.css';
import '@fontsource/roboto-mono/400.css';
import '@fontsource/roboto-mono/500.css';
import 'dayjs/locale/en-gb';
import './localization';

import { CssBaseline, ThemeProvider } from '@mui/material';
import { LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';

import { App } from './App.tsx';
import { API_MOCK_ENABLE, DEV } from './config.ts';
import { initSodium } from './crypto';
import { StartupGate } from './features/StartupGate';
import { followOtherTabs, store } from './store';
import { appTheme } from './theme';

async function startUp() {
  if (DEV && API_MOCK_ENABLE) {
    try {
      const { server } = await import('./test/server');
      await server.start({ onUnhandledRequest: 'bypass' });
    } catch (error) {
      console.error('The API mock could not start', error);
    }
  }

  await initSodium();
}

followOtherTabs(store.dispatch);

const ready = startUp();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Provider store={store}>
      <ThemeProvider theme={appTheme}>
        <CssBaseline>
          <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="en-gb">
            <StartupGate ready={ready}>
              <App />
            </StartupGate>
          </LocalizationProvider>
        </CssBaseline>
      </ThemeProvider>
    </Provider>
  </React.StrictMode>,
);
