import { ThemeProvider } from '@mui/material';
import { renderHook } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';

import { appTheme } from '~/theme';

import { useNavLayout } from '../useNavLayout';

const wrapper = ({ children }: PropsWithChildren) => (
  <ThemeProvider theme={appTheme}>{children}</ThemeProvider>
);

afterEach(async () => {
  await page.viewport(414, 896);
});

describe('useNavLayout', () => {
  it.each([
    [360, 'bottom'],
    [599, 'bottom'],
    [600, 'rail'],
    [899, 'rail'],
    [900, 'drawer'],
    [1280, 'drawer'],
  ])('at %ipx wide uses the %s navigation', async (width, layout) => {
    await page.viewport(width, 800);

    const { result } = renderHook(() => useNavLayout(), { wrapper });

    expect(result.current).toBe(layout);
  });
});
