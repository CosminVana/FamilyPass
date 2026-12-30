import {
  AdminPanelSettingsRounded,
  ContentPasteOffRounded,
  CopyrightRounded,
  DeleteForeverRounded,
  DevicesRounded,
  FileDownloadRounded,
  GavelRounded,
  HistoryRounded,
  KeyRounded,
  LockClockRounded,
  PasswordRounded,
  PersonRounded,
  PolicyRounded,
} from '@mui/icons-material';
import { Alert, Box, Chip, List, MenuItem, Paper, Select, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SettingRow } from '~/components/SettingRow';
import { isGlobalAdministrator } from '~/features/Administration';
import { AppPage } from '~/features/AppShell';
import { SignOutButton } from '~/features/SignOutButton';
import { AUTO_LOCK_OPTIONS, CLIPBOARD_OPTIONS, withCurrent } from '~/hooks/useAccount';
import { usePreferences } from '~/hooks/usePreferences';
import { LICENSES_PATH } from '~/licenses/licensesPage';
import {
  type PreferencesResponse,
  useAccountDetailsQuery,
  useAccountQuery,
  useSessionsSummaryQuery,
  useUpdatePreferencesMutation,
} from '~/store';

const Group = ({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) => (
  <Box component="section" aria-labelledby={id}>
    <Typography
      id={id}
      component="h2"
      variant="subtitle2"
      color="text.secondary"
      sx={{ mb: 1, px: 0.5 }}
    >
      {title}
    </Typography>
    <Paper variant="outlined">
      <List disablePadding>{children}</List>
    </Paper>
  </Box>
);

export const Settings = () => {
  const { t } = useTranslation();
  const { data: summary } = useSessionsSummaryQuery();
  const { data: account } = useAccountDetailsQuery();
  const { data: signedIn } = useAccountQuery();
  const preferences = usePreferences();
  const [updatePreferences, { isLoading: saving }] = useUpdatePreferencesMutation();
  const [failed, setFailed] = useState(false);

  const save = async (change: Partial<PreferencesResponse>) => {
    setFailed(false);
    const result = await updatePreferences({ ...preferences, ...change });
    if (result.error) setFailed(true);
  };

  return (
    <AppPage title={t('screenSettings')}>
      <Stack spacing={3} sx={{ maxWidth: 720, mx: 'auto' }}>
        <Group id="settings-account" title={t('settingsGroupAccount')}>
          <SettingRow
            to="/settings/account"
            icon={<PersonRounded />}
            title={t('screenAccount')}
            description={account?.name ?? undefined}
            value={account?.email}
          />
          <SettingRow
            to="/settings/master-password"
            icon={<PasswordRounded />}
            title={t('screenChangeMasterPassword')}
            description={t('settingsMasterPasswordDescription')}
          />
          <SettingRow
            to="/settings/devices"
            icon={<DevicesRounded />}
            title={t('settingsDevicesTitle')}
            description={summary && t('settingsDevicesCount', { count: summary.total })}
            value={
              summary?.hasNewDevice ? (
                <Chip size="small" color="warning" label={t('settingsDevicesCheck')} />
              ) : undefined
            }
          />
          <SettingRow
            to="/settings/activity"
            icon={<HistoryRounded />}
            title={t('settingsActivityTitle')}
            description={t('settingsActivityDescription')}
          />
          <SettingRow
            to="/settings/keys"
            icon={<KeyRounded />}
            title={t('settingsKeysTitle')}
            description={t('settingsKeysDescription')}
          />
        </Group>

        <Group id="settings-locking" title={t('settingsGroupLocking')}>
          <SettingRow
            icon={<LockClockRounded />}
            title={t('settingsLockAfter')}
            description={t('settingsLockAfterDescription')}
            action={
              <Select
                size="small"
                value={preferences.autoLockMinutes}
                disabled={saving}
                inputProps={{ 'aria-label': t('settingsLockAfter') }}
                onChange={(event) => void save({ autoLockMinutes: Number(event.target.value) })}
              >
                {withCurrent(AUTO_LOCK_OPTIONS, preferences.autoLockMinutes).map((minutes) => (
                  <MenuItem key={minutes} value={minutes}>
                    {t('settingsMinutes', { count: minutes })}
                  </MenuItem>
                ))}
              </Select>
            }
          />
          <SettingRow
            icon={<ContentPasteOffRounded />}
            title={t('settingsClipboardAfter')}
            description={t('settingsClipboardAfterDescription')}
            action={
              <Select
                size="small"
                value={preferences.clipboardClearSeconds}
                disabled={saving}
                inputProps={{ 'aria-label': t('settingsClipboardAfter') }}
                onChange={(event) =>
                  void save({ clipboardClearSeconds: Number(event.target.value) })
                }
              >
                {withCurrent(CLIPBOARD_OPTIONS, preferences.clipboardClearSeconds).map(
                  (seconds) => (
                    <MenuItem key={seconds} value={seconds}>
                      {t('settingsSeconds', { count: seconds })}
                    </MenuItem>
                  ),
                )}
              </Select>
            }
          />
        </Group>
        {failed && <Alert severity="error">{t('settingsPreferencesFailed')}</Alert>}

        <Group id="settings-data" title={t('settingsGroupData')}>
          <SettingRow
            to="/settings/export"
            icon={<FileDownloadRounded />}
            title={t('screenExport')}
            description={t('settingsExportDescription')}
          />
          <SettingRow
            to="/settings/delete-account"
            danger
            icon={<DeleteForeverRounded />}
            title={t('settingsDeleteAccount')}
            description={t('settingsDeleteAccountDescription')}
          />
        </Group>

        <Group id="settings-legal" title={t('settingsGroupLegal')}>
          <SettingRow
            to="/privacy"
            newTab
            icon={<PolicyRounded />}
            title={t('privacyPolicy')}
            description={t('settingsPrivacyDescription')}
          />
          <SettingRow
            to="/terms"
            newTab
            icon={<GavelRounded />}
            title={t('termsOfUse')}
            description={t('settingsTermsDescription')}
          />
          <SettingRow
            to={LICENSES_PATH}
            newTab
            icon={<CopyrightRounded />}
            title={t('licenses')}
            description={t('settingsLicensesDescription')}
          />
        </Group>

        {isGlobalAdministrator(signedIn) && (
          <Group id="settings-administration" title={t('settingsGroupAdministration')}>
            <SettingRow
              to="/settings/administration"
              icon={<AdminPanelSettingsRounded />}
              title={t('screenAdministration')}
              description={t('settingsAdministrationDescription')}
            />
          </Group>
        )}

        <Box>
          <SignOutButton />
        </Box>
      </Stack>
    </AppPage>
  );
};
