import { Box } from '@mui/material';
import { Outlet } from 'react-router';

import { ContactsRepair } from '~/features/ContactsRepair';
import { PlannedInvitesNotice } from '~/features/PlannedInvites';
import { useIdleLock } from '~/hooks/useIdleLock';
import { useNavLayout } from '~/hooks/useNavLayout';
import { usePreferences } from '~/hooks/usePreferences';
import { useVaultKeyDelivery } from '~/hooks/useVaultMembers';

import { SideNav } from './SideNav/component';

export const AppShell = () => {
  const layout = useNavLayout();
  const { autoLockMinutes } = usePreferences();
  useIdleLock(autoLockMinutes);
  useVaultKeyDelivery();

  return (
    <Box sx={{ display: 'flex', minHeight: '100dvh' }}>
      {layout !== 'bottom' && <SideNav variant={layout} />}
      <Box sx={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
        <ContactsRepair />
        <PlannedInvitesNotice />
        <Outlet />
      </Box>
    </Box>
  );
};
