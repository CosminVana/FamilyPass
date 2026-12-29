import { PersonAddAltRounded } from '@mui/icons-material';
import { Alert, Box, Button, Chip, MenuItem, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppTextField } from '~/components/AppTextField';
import { contactStatusOf } from '~/components/ContactStatusChip';
import { AppSelect } from '~/features/AppSelect';
import { CompareDialog } from '~/features/Contacts';
import {
  isCompared,
  PersonKeysError,
  type PersonTarget,
  type ResolvedPerson,
  usePersonResolver,
} from '~/hooks/useContacts';
import type { FamilyCandidate } from '~/hooks/useFamilies';
import { ACCESS_ENDS, type AccessEnd } from '~/hooks/useVaultMembers';
import type { VaultPermissionName } from '~/store';

import { type PeoplePickProblem, peoplePickProblem } from './common';

export interface NewVaultPeople {
  people: ResolvedPerson[];
  permission: VaultPermissionName;
  accessEnd: Exclude<AccessEnd, 'custom'>;
}

type Props = {
  value: NewVaultPeople;
  onChange: (value: NewVaultPeople) => void;
  disabled?: boolean;
  candidates?: readonly FamilyCandidate[];
};

const STATUS_LABEL = {
  verified: 'contactStatusVerified',
  notCompared: 'contactStatusNotCompared',
  changed: 'contactStatusChanged',
  rejected: 'contactStatusRejected',
} as const;

const PROBLEM_TEXT: Record<PeoplePickProblem, string> = {
  notFound: 'inviteNotFound',
  badKeys: 'inviteBadKeys',
  failed: 'inviteLookupFailed',
  self: 'inviteBlockedSelf',
  duplicate: 'vaultPeopleDuplicate',
  notCompared: 'inviteBlockedNotCompared',
  keyChanged: 'inviteBlockedKeyChanged',
  rejected: 'inviteBlockedRejected',
};

export const PeoplePicker = ({ value, onChange, disabled, candidates }: Props) => {
  const { t } = useTranslation();
  const resolve = usePersonResolver();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ kind: PeoplePickProblem; name: string }>();
  const [comparing, setComparing] = useState<ResolvedPerson>();

  const pick = async (target: PersonTarget, name: string) => {
    setBusy(true);
    setProblem(undefined);
    try {
      const result = await resolve(target);
      const kind = peoplePickProblem(result, value.people);
      if (kind || result.status !== 'found') {
        setProblem({ kind: kind ?? 'notFound', name });
        if (kind === 'notCompared' && result.status === 'found') setComparing(result.person);
        return false;
      }
      onChange({ ...value, people: [...value.people, result.person] });
      return true;
    } catch (error) {
      setProblem({ kind: error instanceof PersonKeysError ? 'badKeys' : 'failed', name });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    const typed = email.trim();
    if (typed && (await pick({ email: typed }, typed))) setEmail('');
  };

  const finishComparing = (person: ResolvedPerson) => {
    setComparing(undefined);
    if (!isCompared(person.state)) return;
    setProblem(undefined);
    setEmail('');
    onChange({ ...value, people: [...value.people, person] });
  };

  const picked = new Set(value.people.map((person) => person.userId.toLowerCase()));
  const open = candidates?.filter((candidate) => !picked.has(candidate.userId.toLowerCase()));

  return (
    <Box component="section" aria-labelledby="vault-people-step">
      <Typography id="vault-people-step" variant="subtitle2" sx={{ mb: 1 }}>
        {t('vaultAddPeople')}
      </Typography>
      {candidates ? (
        <Box>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {t('familyVaultPickHint')}
          </Typography>
          {open && open.length > 0 ? (
            <Stack direction="row" gap={1} flexWrap="wrap" aria-label={t('familyVaultCandidates')}>
              {open.map((candidate) => (
                <Chip
                  key={candidate.userId}
                  variant="outlined"
                  icon={<PersonAddAltRounded />}
                  label={candidate.name}
                  disabled={disabled || busy}
                  onClick={() => void pick({ userId: candidate.userId }, candidate.name)}
                />
              ))}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t('familyVaultNoCandidates')}
            </Typography>
          )}
        </Box>
      ) : (
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} alignItems={{ sm: 'flex-start' }}>
          <AppTextField
            type="email"
            label={t('inviteEmail')}
            value={email}
            disabled={disabled || busy}
            onChange={(event) => setEmail(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void add();
              }
            }}
            helperText={t('vaultAddPeopleHint')}
            sx={{ flex: 1 }}
          />
          <Button
            variant="outlined"
            startIcon={<PersonAddAltRounded />}
            onClick={() => void add()}
            disabled={disabled || busy || !email.trim()}
            sx={{ minHeight: 56 }}
          >
            {t('vaultAddPerson')}
          </Button>
        </Stack>
      )}
      {problem && (
        <Alert severity="warning" sx={{ mt: 1.5 }}>
          {t(PROBLEM_TEXT[problem.kind], { name: problem.name })}
        </Alert>
      )}
      {comparing && <CompareDialog person={comparing} onClose={finishComparing} />}
      {value.people.length > 0 && (
        <>
          <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1.5 }}>
            {value.people.map((person) => (
              <Chip
                key={person.userId}
                label={`${person.displayName?.trim() || person.email} · ${t(
                  STATUS_LABEL[contactStatusOf(person.state)],
                )}`}
                onDelete={
                  disabled
                    ? undefined
                    : () =>
                        onChange({
                          ...value,
                          people: value.people.filter((other) => other.userId !== person.userId),
                        })
                }
              />
            ))}
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ mt: 2 }}>
            <AppSelect
              label={t('invitePermission')}
              value={value.permission}
              disabled={disabled}
              onChange={(event) =>
                onChange({ ...value, permission: event.target.value as VaultPermissionName })
              }
            >
              {(['View', 'Edit', 'Manage'] as const).map((option) => (
                <MenuItem key={option} value={option}>
                  {t(`permission${option}`)}
                </MenuItem>
              ))}
            </AppSelect>
            <AppSelect
              label={t('inviteAccessEnd')}
              value={value.accessEnd}
              disabled={disabled}
              onChange={(event) =>
                onChange({ ...value, accessEnd: event.target.value as NewVaultPeople['accessEnd'] })
              }
            >
              {ACCESS_ENDS.filter((option) => option !== 'custom').map((option) => (
                <MenuItem key={option} value={option}>
                  {t(`accessEnd_${option}`)}
                </MenuItem>
              ))}
            </AppSelect>
          </Stack>
        </>
      )}
    </Box>
  );
};
