import { Avatar, Box, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';

import { ContactStatusChip } from '~/components/ContactStatusChip';
import type { ResolvedPerson } from '~/hooks/useContacts';
import { hueFor } from '~/theme';

import { contactStatusOf, personName } from './common';

export const PersonHeader = ({ person }: { person: ResolvedPerson }) => {
  const { t } = useTranslation();
  const name = personName(person, t('personUnknown'));

  return (
    <Stack direction="row" alignItems="center" gap={1.75}>
      <Avatar
        aria-hidden="true"
        sx={{ width: 48, height: 48, bgcolor: `hues.${hueFor(person.userId)}` }}
      >
        {name.charAt(0).toLocaleUpperCase()}
      </Avatar>
      <Box sx={{ minWidth: 0 }}>
        <Typography component="h2" variant="h6" noWrap>
          {name}
        </Typography>
        <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
          {person.email && person.email !== name && (
            <Typography variant="body2" color="text.secondary" noWrap>
              {person.email}
            </Typography>
          )}
          <ContactStatusChip status={contactStatusOf(person.state)} />
        </Stack>
      </Box>
    </Stack>
  );
};
