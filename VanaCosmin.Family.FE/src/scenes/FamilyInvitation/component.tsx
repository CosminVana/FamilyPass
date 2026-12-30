import { FamilyRestroomRounded } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';

import { answerProblem, type InvitationProblem, invitationProblem } from '~/hooks/useFamilies';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useLinkValues } from '~/hooks/useLinkValues';
import { returnToSearch } from '~/hooks/useReturnTo';
import {
  commandErrors,
  useAnswerFamilyInvitationMutation,
  useAppStateSelector,
  useFamilyInvitationPreviewQuery,
} from '~/store';

const PROBLEM_TEXT: Record<InvitationProblem | 'member', string> = {
  gone: 'familyInvitationGone',
  accepted: 'familyInvitationAccepted',
  mismatch: 'familyInvitationMismatch',
  unconfirmed: 'familyInvitationUnconfirmed',
  member: 'familyInvitationAlreadyMember',
};

export const FamilyInvitation = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { token = '' } = useLinkValues('/families/invitations');
  const signedIn = useAppStateSelector((state) => state.auth.status) === 'signedIn';
  const unlocked = useKeyRingUnlocked();
  const {
    data: invitation,
    isLoading,
    isError,
  } = useFamilyInvitationPreviewQuery(token, { skip: !signedIn || !token });
  const [answer, { isLoading: answering }] = useAnswerFamilyInvitationMutation();
  const [answerError, setAnswerError] = useState<string>();
  const back = returnToSearch(pathname);

  const respond = async (accept: boolean) => {
    if (!invitation) return;
    setAnswerError(undefined);
    try {
      await answer({ invitationId: invitation.id, accept }).unwrap();
      void navigate(accept ? `/families/${invitation.familyId}` : '/families', {
        replace: true,
        state: { notice: accept ? 'familyJoined' : 'familyInvitationDeclined' },
      });
    } catch (error) {
      const problem = answerProblem(commandErrors(error));
      setAnswerError(problem ? PROBLEM_TEXT[problem] : 'familyInvitationAnswerFailed');
    }
  };

  const body = () => {
    if (!token) return <Alert severity="warning">{t('linkMissingText')}</Alert>;
    if (!signedIn)
      return (
        <Stack spacing={2}>
          <Typography>{t('familyInvitationSignIn')}</Typography>
          <Stack direction="row" gap={1} flexWrap="wrap">
            <Button variant="contained" component={Link} to={`/login${back}`}>
              {t('signIn')}
            </Button>
            <Button component={Link} to="/register">
              {t('familyInvitationRegister')}
            </Button>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {t('familyInvitationRegisterHint')}
          </Typography>
        </Stack>
      );
    if (isLoading) return <CircularProgress aria-label={t('loading')} />;
    if (isError || !invitation)
      return <Alert severity="warning">{t('familyInvitationNotFound')}</Alert>;

    const problem = invitationProblem(invitation);
    return (
      <Stack spacing={2.5}>
        <Stack direction="row" alignItems="center" gap={2}>
          <Box
            aria-hidden="true"
            sx={(theme) => ({
              display: 'grid',
              placeItems: 'center',
              width: 48,
              height: 48,
              borderRadius: 2,
              bgcolor: theme.palette.tint.sky100,
              color: 'primary.dark',
            })}
          >
            <FamilyRestroomRounded />
          </Box>
          <Box>
            <Typography variant="h6" component="h2">
              {invitation.familyName}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('familyMemberCount', { count: invitation.familyMemberCount })}
            </Typography>
          </Box>
        </Stack>
        <Typography>
          {t('familyInvitationText', {
            name: invitation.invitedByName ?? t('invitationSomeone'),
            role: t(`familyRole${invitation.role}`),
          })}
        </Typography>
        {invitation.plannedVaultCount > 0 && (
          <Typography variant="body2" color="text.secondary">
            {t('familyInvitationPlannedVaults', { count: invitation.plannedVaultCount })}
          </Typography>
        )}
        {problem ? (
          <Alert severity={problem === 'accepted' ? 'info' : 'warning'}>
            {t(PROBLEM_TEXT[problem], { name: invitation.invitedByName ?? t('invitationSomeone') })}
          </Alert>
        ) : !unlocked ? (
          <Stack spacing={1.5}>
            <Typography variant="body2" color="text.secondary">
              {t('familyInvitationUnlock')}
            </Typography>
            <div>
              <Button variant="contained" component={Link} to={`/unlock${back}`}>
                {t('unlock')}
              </Button>
            </div>
          </Stack>
        ) : (
          <Stack direction="row" gap={1} justifyContent="flex-end">
            <Button disabled={answering} onClick={() => void respond(false)}>
              {t('invitationDecline')}
            </Button>
            <Button
              variant="contained"
              size="large"
              disabled={answering}
              onClick={() => void respond(true)}
            >
              {t('familyInvitationJoin')}
            </Button>
          </Stack>
        )}
        {problem === 'accepted' && (
          <div>
            <Button component={Link} to={`/families/${invitation.familyId}`}>
              {t('familyInvitationOpenFamily')}
            </Button>
          </div>
        )}
        {answerError && (
          <Alert severity="error">
            {t(answerError, { name: invitation.invitedByName ?? t('invitationSomeone') })}
          </Alert>
        )}
        <Typography variant="caption" color="text.secondary">
          {t('familyInvitationVaultNote')}
        </Typography>
      </Stack>
    );
  };

  return (
    <Container component="main" maxWidth="sm">
      <Stack spacing={3} sx={{ minHeight: '100dvh', py: 6 }} justifyContent="center">
        <Typography variant="h4" component="h1" color="primary.dark">
          {t('screenFamilyInvitation')}
        </Typography>
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          {body()}
        </Paper>
      </Stack>
    </Container>
  );
};
