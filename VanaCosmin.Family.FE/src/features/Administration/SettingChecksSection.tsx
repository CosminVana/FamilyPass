import { FactCheckRounded } from '@mui/icons-material';
import { Alert, Box, Paper, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';
import { useLazySettingChecksQuery } from '~/store';

export const SettingChecksSection = () => {
  const { t } = useTranslation();
  const [check, { currentData: result, isFetching, isError }] = useLazySettingChecksQuery();

  return (
    <Box component="section" aria-labelledby="setting-checks-heading">
      <Typography id="setting-checks-heading" component="h2" variant="h6" sx={{ mb: 1.5 }}>
        {t('adminSettingsHeading')}
      </Typography>
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2} alignItems="flex-start">
          <Typography variant="body2" color="text.secondary">
            {t('adminSettingsText')}
          </Typography>
          <AppButton
            startIcon={<FactCheckRounded />}
            disabled={isFetching}
            onClick={() => void check()}
          >
            {t('adminSettingsCheck')}
          </AppButton>
          {isError && !isFetching && <Alert severity="error">{t('adminSettingsFailed')}</Alert>}
          {result && (
            <Alert severity={result.safe ? 'success' : 'warning'} sx={{ width: '100%' }}>
              {t(result.safe ? 'adminSettingsSafe' : 'adminSettingsUnsafe')}{' '}
              {result.yourAddress && t('adminSettingsAddress', { address: result.yourAddress })}
              <Stack component="ul" spacing={1} sx={{ m: 0, mt: 1, pl: 2.5 }}>
                {result.checks
                  .filter((entry) => !entry.safe)
                  .map(({ setting, problems }) => (
                    <Box component="li" key={setting}>
                      <Typography
                        variant="body2"
                        fontWeight={500}
                        sx={{ overflowWrap: 'anywhere' }}
                      >
                        {setting}
                      </Typography>
                      <Typography variant="body2">{problems.join(' ')}</Typography>
                    </Box>
                  ))}
              </Stack>
            </Alert>
          )}
        </Stack>
      </Paper>
    </Box>
  );
};
