import '@mui/x-date-pickers/themeAugmentation';

import { createTheme } from '@mui/material/styles';
import type { CSSProperties } from 'react';

export const HUES = {
  sky: '#27A4F6',
  deep: '#0074D3',
  ember: '#F26529',
  green: '#5E9E3C',
  slate: '#5B6E7F',
  plum: '#8E5BA8',
  teal: '#1E9488',
  gold: '#E3A21A',
  rose: '#D2557A',
} as const;

export type Hue = keyof typeof HUES;

export const HUE_NAMES = Object.keys(HUES) as Hue[];

export const hueFor = (value: string): Hue => {
  let hash = 0;
  for (const char of value) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return HUE_NAMES[hash % HUE_NAMES.length];
};

type Tints = {
  sky50: string;
  sky100: string;
  ember50: string;
  butter50: string;
  error50: string;
  success50: string;
  grey: string;
  hairline: string;
  outline: string;
};

type TextSafe = {
  error: string;
  ember: string;
  success: string;
  warning: string;
  info: string;
};

type SecretColours = {
  digit: string;
  symbol: string;
};

declare module '@mui/material/styles' {
  interface Palette {
    accent: {
      yellow: string;
      orange: string;
      lightBlue: string;
    };
    hues: typeof HUES;
    tint: Tints;
    textSafe: TextSafe;
    secret: SecretColours;
  }
  interface PaletteOptions {
    accent?: {
      yellow: string;
      orange: string;
      lightBlue: string;
    };
    hues?: typeof HUES;
    tint?: Tints;
    textSafe?: TextSafe;
    secret?: SecretColours;
  }
  interface TypographyVariants {
    secret: CSSProperties;
  }
  interface TypographyVariantsOptions {
    secret?: CSSProperties;
  }
}

declare module '@mui/material/Typography' {
  interface TypographyPropsVariantOverrides {
    secret: true;
  }
}

export const MONO_FONT_FAMILY = "'Roboto Mono', ui-monospace, 'Cascadia Mono', Consolas, monospace";

export const NAV_RAIL_WIDTH = 80;
export const NAV_DRAWER_WIDTH = 264;

export const appTheme = createTheme({
  palette: {
    accent: {
      yellow: '#FFE9B3',
      orange: '#F26529',
      lightBlue: '#A6E1FF',
    },
    hues: HUES,
    tint: {
      sky50: '#EAF6FE',
      sky100: '#D4EDFD',
      ember50: '#FEF0EA',
      butter50: '#FFF8E6',
      error50: '#FEEDEC',
      success50: '#F0F8EC',
      grey: '#EDEDED',
      hairline: '#EEEDEE',
      outline: '#C8C6C8',
    },
    textSafe: {
      error: '#C62828',
      ember: '#B4470F',
      success: '#3F7A22',
      warning: '#7A5200',
      info: '#075A9E',
    },
    secret: {
      digit: '#0074D3',
      symbol: '#B4470F',
    },
    action: {
      disabled: '#E4E4E4',
      hoverOpacity: 0.2,
    },
    primary: {
      main: '#27A4F6',
      dark: '#0074D3',
      light: '#82CCFD',
    },
    secondary: {
      main: '#F26529',
      dark: '#D95822',
      light: '#FA9468',
    },
    warning: {
      main: '#FFC76E',
    },
    error: {
      main: '#F44336',
      light: '#FFA9A9',
    },
    success: {
      main: '#71B54D',
      light: '#CEE8C6',
    },
    background: {
      default: '#F5F5F5',
      paper: '#FFFFFF',
    },
    divider: '#DDDBDD',
    text: {
      primary: '#4D4D4D',
      secondary: '#707070',
      disabled: '#9E9E9E',
    },
  },
  typography: {
    h1: {
      fontSize: '3.5rem',
      fontWeight: 700,
    },
    h2: {
      fontSize: '2.5rem',
      fontWeight: 700,
    },
    h3: {
      fontSize: '2.25rem',
      fontWeight: 400,
    },
    h4: {
      fontSize: '1.5rem',
      fontWeight: 500,
    },
    h5: {
      fontSize: '1.25rem',
      fontWeight: 500,
    },
    h6: {
      fontSize: '1rem',
      fontWeight: 700,
    },
    subtitle1: {
      fontSize: '1rem',
      fontWeight: 500,
    },
    subtitle2: {
      fontSize: '0.88rem',
      fontWeight: 700,
    },
    body1: {
      fontSize: '1rem',
      fontWeight: 400,
    },
    body2: {
      fontSize: '0.88rem',
      fontWeight: 400,
    },
    button: {
      fontSize: '0.88rem',
      fontWeight: 500,
      textTransform: 'none',
    },
    caption: {
      fontSize: '0.75rem',
      fontWeight: 400,
    },
    secret: {
      fontFamily: MONO_FONT_FAMILY,
      fontWeight: 500,
      letterSpacing: '0.04em',
      overflowWrap: 'anywhere',
    },
  },
  shape: {
    borderRadius: 14,
  },
  components: {
    MuiUseMediaQuery: {
      defaultProps: {
        noSsr: true,
      },
    },
    MuiTypography: {
      defaultProps: {
        variantMapping: { secret: 'span' },
      },
    },
    MuiButton: {
      styleOverrides: {
        contained: ({ theme }) => ({
          color: theme.palette.common.white,
          '&.Mui-disabled': {
            backgroundColor: theme.palette.action.disabled,
          },
        }),
        containedPrimary: ({ theme }) => ({
          backgroundColor: theme.palette.primary.dark,
          '&:hover': {
            backgroundColor: '#005EAB',
          },
        }),
        sizeLarge: {
          minHeight: 56,
          borderRadius: 28,
          paddingLeft: 32,
          paddingRight: 32,
        },
        root: ({ theme }) => ({
          '&.Mui-disabled': {
            color: theme.palette.text.disabled,
          },
        }),
      },
    },
    MuiFab: {
      styleOverrides: {
        primary: ({ theme }) => ({
          backgroundColor: theme.palette.primary.dark,
          '&:hover': {
            backgroundColor: '#005EAB',
          },
        }),
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          borderRadius: 14,
        },
      },
    },
    MuiInputAdornment: {
      styleOverrides: {
        root: ({ theme }) => ({
          color: theme.palette.text.secondary,
        }),
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        input: {
          fontWeight: 700,
        },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        colorDefault: ({ theme }) => ({
          backgroundColor: theme.palette.background.paper,
        }),
      },
    },
    MuiPickersOutlinedInput: {
      styleOverrides: {
        input: {
          fontWeight: 700,
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        flexContainer: {
          height: '100%',
        },
        indicator: {
          height: 4,
          borderRadius: 2,
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: ({ theme }) => ({
          fontSize: theme.typography.body1.fontSize,
        }),
      },
    },
  },
});
