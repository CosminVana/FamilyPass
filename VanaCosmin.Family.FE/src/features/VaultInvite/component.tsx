import { zodResolver } from '@hookform/resolvers/zod';
import { FingerprintRounded, PersonAddAltRounded, PersonSearchRounded } from '@mui/icons-material';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControlLabel,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from '@mui/material';
import type { Dayjs } from 'dayjs';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { AppTextField } from '~/components/AppTextField';
import { ContactStatusChip, contactStatusOf } from '~/components/ContactStatusChip';
import { AppDatePicker } from '~/features/AppDatePicker';
import { AppSelect } from '~/features/AppSelect';
import { CompareDialog } from '~/features/Contacts';
import {
  PersonKeysError,
  type PersonTarget,
  type ResolvedPerson,
  usePersonResolver,
} from '~/hooks/useContacts';
import type { FamilyCandidate } from '~/hooks/useFamilies';
import {
  ACCESS_ENDS,
  type AccessEnd,
  accessEndDate,
  type InviteResult,
} from '~/hooks/useVaultMembers';
import type { VaultMemberResponse, VaultPermissionName } from '~/store';
import { hueFor } from '~/theme';

import {
  type InviteBlocker,
  inviteBlocker,
  inviteEmailSchema,
  type InviteEmailValues,
  PERMISSIONS,
} from './common';

type Lookup =
  | { status: 'idle' | 'loading' | 'notFound' | 'badKeys' | 'failed' }
  | { status: 'found'; person: ResolvedPerson };

type Props = {
  members: readonly VaultMemberResponse[];
  onInvite: (
    person: ResolvedPerson,
    permission: VaultPermissionName,
    expiresAt: string | null,
  ) => Promise<InviteResult>;
  onCancel: () => void;
  candidates?: readonly FamilyCandidate[];
  waiting?: readonly string[];
  initialUserId?: string;
};

const BLOCKER_TEXT: Record<InviteBlocker, string> = {
  self: 'inviteBlockedSelf',
  alreadyMember: 'inviteBlockedMember',
  notCompared: 'inviteBlockedNotCompared',
  keyChanged: 'inviteBlockedKeyChanged',
  rejected: 'inviteBlockedRejected',
};

const NEEDS_COMPARISON = new Set<InviteBlocker>(['notCompared', 'keyChanged', 'rejected']);

const SEVERITY: Record<InviteBlocker, 'info' | 'warning' | 'error'> = {
  self: 'info',
  alreadyMember: 'info',
  notCompared: 'warning',
  keyChanged: 'error',
  rejected: 'error',
};

const RESULT_TEXT: Partial<Record<InviteResult, string>> = {
  notCompared: 'inviteNotCompared',
  locked: 'vaultActionLocked',
  forbidden: 'vaultActionForbidden',
  conflict: 'inviteConflict',
  invalid: 'inviteInvalid',
  tooMany: 'inviteTooMany',
  failed: 'vaultActionFailed',
};

export const VaultInvite = ({
  members,
  onInvite,
  onCancel,
  candidates,
  waiting,
  initialUserId,
}: Props) => {
  const { t } = useTranslation();
  const resolve = usePersonResolver();
  const [lookup, setLookup] = useState<Lookup>({ status: 'idle' });
  const [permission, setPermission] = useState<VaultPermissionName>('View');
  const [accessEnd, setAccessEnd] = useState<AccessEnd>('never');
  const [customDate, setCustomDate] = useState<Dayjs | null>(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<InviteResult>();
  const [comparing, setComparing] = useState(false);
  const { control, handleSubmit } = useForm<InviteEmailValues>({
    resolver: zodResolver(inviteEmailSchema),
    defaultValues: { email: '' },
  });

  const lookUp = async (target: PersonTarget) => {
    setResult(undefined);
    setLookup({ status: 'loading' });
    try {
      const found = await resolve(target);
      setLookup(found.status === 'found' ? found : { status: 'notFound' });
    } catch (error) {
      setLookup({ status: error instanceof PersonKeysError ? 'badKeys' : 'failed' });
    }
  };
  const find = handleSubmit(({ email }) => lookUp({ email }));

  const initial = initialUserId
    ? candidates?.find(
        (candidate) => candidate.userId.toLowerCase() === initialUserId.toLowerCase(),
      )
    : undefined;
  useEffect(() => {
    if (initial) void lookUp({ userId: initial.userId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial?.userId]);

  const person = lookup.status === 'found' ? lookup.person : undefined;
  const blocker = person ? inviteBlocker(person, members) : undefined;
  const customMissing = accessEnd === 'custom' && !customDate;
  const name = person ? person.displayName?.trim() || person.email || '' : '';

  const invite = async () => {
    if (!person || blocker || customMissing) return;
    setSending(true);
    setResult(undefined);
    const outcome = await onInvite(
      person,
      permission,
      accessEndDate(accessEnd, new Date(), customDate?.toDate()),
    );
    setSending(false);
    setResult(outcome);
  };

  return (
    <Stack spacing={3}>
      {candidates ? (
        <Box component="section" aria-labelledby="family-candidates-heading">
          <Typography id="family-candidates-heading" variant="subtitle2" sx={{ mb: 1 }}>
            {t('familyVaultAddFrom')}
          </Typography>
          {candidates.length > 0 ? (
            <Stack direction="row" gap={1} flexWrap="wrap">
              {candidates.map((candidate) => (
                <Chip
                  key={candidate.userId}
                  variant={candidate.userId === person?.userId ? 'filled' : 'outlined'}
                  color={candidate.userId === person?.userId ? 'primary' : 'default'}
                  icon={<PersonAddAltRounded />}
                  label={candidate.name}
                  disabled={lookup.status === 'loading' || sending}
                  onClick={() => void lookUp({ userId: candidate.userId })}
                />
              ))}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {t('familyVaultNoCandidates')}
            </Typography>
          )}
          {waiting && waiting.length > 0 && (
            <Stack spacing={0.5} sx={{ mt: 1.5 }}>
              {waiting.map((email) => (
                <Typography key={email} variant="body2" color="text.secondary">
                  {t('familyVaultWaiting', { email })}
                </Typography>
              ))}
            </Stack>
          )}
        </Box>
      ) : (
        <Box component="form" noValidate onSubmit={(event) => void find(event)}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            gap={1.5}
            alignItems={{ sm: 'flex-start' }}
          >
            <Controller
              control={control}
              name="email"
              render={({ field, fieldState }) => (
                <AppTextField
                  {...field}
                  type="email"
                  label={t('inviteEmail')}
                  autoComplete="off"
                  error={!!fieldState.error}
                  helperText={
                    fieldState.error?.message ? t(fieldState.error.message) : t('inviteEmailHint')
                  }
                  sx={{ flex: 1 }}
                />
              )}
            />
            <Button
              type="submit"
              variant="outlined"
              startIcon={<PersonSearchRounded />}
              disabled={lookup.status === 'loading'}
              sx={{ minHeight: 56 }}
            >
              {t('inviteFind')}
            </Button>
          </Stack>
        </Box>
      )}
      {lookup.status === 'loading' && <CircularProgress aria-label={t('inviteFinding')} />}
      {lookup.status === 'notFound' && <Alert severity="warning">{t('inviteNotFound')}</Alert>}
      {lookup.status === 'badKeys' && <Alert severity="error">{t('inviteBadKeys')}</Alert>}
      {lookup.status === 'failed' && <Alert severity="error">{t('inviteLookupFailed')}</Alert>}

      {person && (
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Stack direction="row" alignItems="center" gap={2}>
            <Avatar aria-hidden="true" sx={{ bgcolor: `hues.${hueFor(person.userId)}` }}>
              {name.charAt(0).toLocaleUpperCase()}
            </Avatar>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography noWrap>{name}</Typography>
              {person.email && person.email !== name && (
                <Typography variant="body2" color="text.secondary" noWrap>
                  {person.email}
                </Typography>
              )}
            </Box>
            {!person.isSelf && <ContactStatusChip status={contactStatusOf(person.state)} />}
          </Stack>
          {blocker && (
            <Alert severity={SEVERITY[blocker]} sx={{ mt: 2 }}>
              {t(BLOCKER_TEXT[blocker], { name })}
            </Alert>
          )}
          {blocker && NEEDS_COMPARISON.has(blocker) && (
            <Button
              variant="outlined"
              startIcon={<FingerprintRounded />}
              onClick={() => setComparing(true)}
              sx={{ mt: 2 }}
            >
              {t('grantCompare')}
            </Button>
          )}
        </Paper>
      )}
      {person && comparing && (
        <CompareDialog
          person={person}
          onClose={(compared) => {
            setComparing(false);
            setResult(undefined);
            setLookup({ status: 'found', person: compared });
          }}
        />
      )}

      <Box component="fieldset" sx={{ border: 0, p: 0, m: 0 }}>
        <Typography component="legend" variant="subtitle2" sx={{ mb: 1 }}>
          {t('invitePermission')}
        </Typography>
        <RadioGroup
          value={permission}
          onChange={(event) => setPermission(event.target.value as VaultPermissionName)}
          sx={{
            display: 'grid',
            gap: 1.5,
            gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
          }}
        >
          {PERMISSIONS.map((option) => (
            <Paper key={option} variant="outlined" sx={{ p: 1.5 }}>
              <FormControlLabel
                value={option}
                control={<Radio />}
                label={
                  <Box>
                    <Typography>{t(`permission${option}`)}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {t(`permission${option}Text`)}
                    </Typography>
                  </Box>
                }
              />
            </Paper>
          ))}
        </RadioGroup>
      </Box>

      <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>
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
            sx={{ width: '100%' }}
          />
        )}
      </Stack>

      <Alert severity="info">{t('inviteKeyNote')}</Alert>
      {result && result !== 'done' && RESULT_TEXT[result] && (
        <Alert severity="error">{t(RESULT_TEXT[result])}</Alert>
      )}

      <Stack direction="row" justifyContent="flex-end" gap={1}>
        <Button onClick={onCancel}>{t('cancel')}</Button>
        <Button
          variant="contained"
          onClick={() => void invite()}
          disabled={!person || !!blocker || customMissing || sending}
        >
          {t('inviteSend')}
        </Button>
      </Stack>
    </Stack>
  );
};
