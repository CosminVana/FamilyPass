import { Visibility, VisibilityOff } from '@mui/icons-material';
import { IconButton, InputAdornment, type TextFieldProps, Tooltip } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppTextField } from '~/components/AppTextField';
import { MONO_FONT_FAMILY } from '~/theme';

type Props = Omit<TextFieldProps, 'type'> & {
  mono?: boolean;
};

export const PasswordField = ({ mono = false, slotProps, ...props }: Props) => {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const toggleLabel = visible ? t('passwordHide') : t('passwordShow');

  return (
    <AppTextField
      {...props}
      type={visible ? 'text' : 'password'}
      slotProps={{
        ...slotProps,
        htmlInput: {
          autoCapitalize: 'none',
          autoCorrect: 'off',
          spellCheck: false,
          ...(slotProps?.htmlInput as object),
          style: mono ? { fontFamily: MONO_FONT_FAMILY } : undefined,
        },
        input: {
          ...(slotProps?.input as object),
          endAdornment: (
            <InputAdornment position="end">
              <Tooltip title={toggleLabel}>
                <IconButton
                  aria-label={toggleLabel}
                  aria-pressed={visible}
                  onClick={() => setVisible((v) => !v)}
                  edge="end"
                  disabled={props.disabled}
                >
                  {visible ? <VisibilityOff /> : <Visibility />}
                </IconButton>
              </Tooltip>
            </InputAdornment>
          ),
        },
      }}
    />
  );
};
