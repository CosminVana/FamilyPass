import { Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack } from '@mui/material';
import type { Dayjs } from 'dayjs';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';
import { AppDatePicker } from '~/features/AppDatePicker';
import { AppSelect } from '~/features/AppSelect';
import { ACCESS_ENDS, type AccessEnd, accessEndDate } from '~/hooks/useVaultMembers';

type Props = {
  name: string;
  onCancel: () => void;
  onConfirm: (expiresAt: string | null) => void;
};

export const AccessEndDialog = ({ name, onCancel, onConfirm }: Props) => {
  const { t } = useTranslation();
  const [accessEnd, setAccessEnd] = useState<AccessEnd>('never');
  const [customDate, setCustomDate] = useState<Dayjs | null>(null);
  const missing = accessEnd === 'custom' && !customDate;

  return (
    <Dialog open onClose={onCancel} maxWidth="xs" fullWidth aria-labelledby="access-end-title">
      <DialogTitle id="access-end-title">{t('memberAccessEndTitle', { name })}</DialogTitle>
      <DialogContent>
        <Stack gap={2} sx={{ pt: 1 }}>
          <AppSelect
            label={t('inviteAccessEnd')}
            value={accessEnd}
            onChange={(event) => setAccessEnd(event.target.value as AccessEnd)}
          >
            {ACCESS_ENDS.map((option) => (
              <MenuItem key={option} value={option}>
                {t(`accessEnd_${option}`)}
              </MenuItem>
            ))}
          </AppSelect>
          {accessEnd === 'custom' && (
            <AppDatePicker
              label={t('inviteAccessEndDate')}
              value={customDate}
              onChange={(value) => setCustomDate(value)}
              disablePast
            />
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <AppButton onClick={onCancel} variant="text">
          {t('cancel')}
        </AppButton>
        <AppButton
          disabled={missing}
          onClick={() => onConfirm(accessEndDate(accessEnd, new Date(), customDate?.toDate()))}
        >
          {t('memberAccessEndSave')}
        </AppButton>
      </DialogActions>
    </Dialog>
  );
};
