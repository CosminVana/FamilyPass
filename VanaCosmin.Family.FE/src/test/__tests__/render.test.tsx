import { Typography } from '@mui/material';
import { screen } from '@testing-library/react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import { useAppStateSelector } from '~/store';

import { renderWithProviders } from '../render';

const Probe = () => {
  const { pathname } = useLocation();
  const status = useAppStateSelector((state) => state.auth.status);
  const { t } = useTranslation();

  return (
    <>
      <Typography>{`path:${pathname}`}</Typography>
      <Typography>{`status:${status}`}</Typography>
      <Typography>{t('cancel')}</Typography>
      <Link to="/other">go</Link>
    </>
  );
};

describe('renderWithProviders', () => {
  it('starts on the given route with the given Redux state', () => {
    renderWithProviders(<Probe />, {
      route: '/items/42',
      preloadedState: { auth: { status: 'signedIn' } },
    });

    expect(screen.getByText('path:/items/42')).toBeInTheDocument();
    expect(screen.getByText('status:signedIn')).toBeInTheDocument();
    expect(screen.getByText('Cancel')).toBeInTheDocument();
  });

  it('renders extra routes and returns a user-event instance', async () => {
    const { user, store } = renderWithProviders(<Probe />, {
      routes: [{ path: '/other', element: <h1>Other page</h1> }],
    });

    await user.click(screen.getByRole('link', { name: 'go' }));

    expect(screen.getByRole('heading', { name: 'Other page' })).toBeInTheDocument();
    expect(store.getState().auth.status).toBe('unknown');
  });
});
