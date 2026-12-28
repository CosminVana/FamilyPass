import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';

import { AppPage } from '~/features/AppShell';
import { PasswordGenerator } from '~/features/PasswordGenerator';
import { useNavLayout } from '~/hooks/useNavLayout';

export const Generator = () => {
  const { t } = useTranslation();
  const layout = useNavLayout();

  return (
    <AppPage title={t('screenGenerator')} backTo={layout === 'bottom' ? '/items' : undefined}>
      <Box sx={{ maxWidth: 720, mx: 'auto' }}>
        <PasswordGenerator />
      </Box>
    </AppPage>
  );
};
