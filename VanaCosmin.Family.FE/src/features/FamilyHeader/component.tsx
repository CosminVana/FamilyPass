import { Box, Chip, Stack, Tab, Tabs, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { VaultTile } from '~/components/VaultTile';
import type { FamilyResponse } from '~/store';

const FAMILY_TABS = [
  { key: 'vaults', label: 'familyTabVaults', path: '' },
  { key: 'members', label: 'familyTabMembers', path: '/members' },
  { key: 'activity', label: 'familyTabActivity', path: '/activity' },
  { key: 'settings', label: 'familyTabSettings', path: '/settings' },
] as const;

export type FamilyTab = (typeof FAMILY_TABS)[number]['key'];

type Props = {
  family: FamilyResponse;
  tab: FamilyTab;
};

export const FamilyHeader = ({ family, tab }: Props) => {
  const { t } = useTranslation();
  return (
    <>
      <Stack direction="row" alignItems="center" gap={2}>
        <VaultTile hue="green" icon="home" />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography component="h2" variant="h5" noWrap>
            {family.name}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('familyMemberCount', { count: family.memberCount })}
          </Typography>
        </Box>
        <Chip size="small" label={t(`familyRole${family.myRole}`)} />
      </Stack>
      <Tabs value={tab} variant="scrollable" aria-label={t('familyTabs')}>
        {FAMILY_TABS.map((entry) => (
          <Tab
            key={entry.key}
            value={entry.key}
            label={t(entry.label)}
            component={Link}
            to={`/families/${family.id}${entry.path}`}
          />
        ))}
      </Tabs>
    </>
  );
};
