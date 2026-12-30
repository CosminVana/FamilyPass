import { OpenInNewRounded } from '@mui/icons-material';
import { Box, IconButton, Link as MuiLink, Stack, Tooltip, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { AppSnackbar } from '~/components/AppSnackbar';
import { FavoriteToggle } from '~/components/FavoriteToggle';
import { SecretText } from '~/components/SecretText';
import { VaultLabel } from '~/components/VaultLabel';
import { useCopy } from '~/hooks/useClipboard';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import { hueFor } from '~/theme';

import { type DetailItem, formatDate, safeWebAddress } from './common';
import { FieldRow } from './FieldRow';
import { ItemMenu } from './ItemMenu';
import { OlderVersionAlert } from './OlderVersionAlert';

type Props = {
  item: DetailItem;
  vault?: VaultSummary;
  currentUserId?: string;
  memberName?: (userId: string) => string | undefined;
  withHeader?: boolean;
  fieldsOnly?: boolean;
  onMoveToTrash?: () => void;
  isFavorite?: boolean;
  onFavoriteChange?: (isFavorite: boolean) => void;
};

export const ItemDetails = ({
  item,
  vault,
  currentUserId,
  memberName,
  withHeader = false,
  fieldsOnly = false,
  onMoveToTrash,
  isFavorite = false,
  onFavoriteChange,
}: Props) => {
  const { t } = useTranslation();
  const { copy, result, clearSeconds, dismiss } = useCopy();
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const { title, username, password, urls, notes, customFields } = item.payload;
  const vaultName = vault?.name ?? t('vaultUnnamed');
  const editedBy = () => {
    const date = formatDate(item.updatedAt);
    if (item.updatedByUserId === currentUserId) return t('itemEditedByYou', { date });
    const name = memberName?.(item.updatedByUserId);
    return name ? t('itemEditedByName', { date, name }) : t('itemEditedByMember', { date });
  };

  useEffect(() => {
    const hideAll = () => setRevealed({});
    window.addEventListener('blur', hideAll);
    return () => window.removeEventListener('blur', hideAll);
  }, []);

  const secret = (key: string, value: string, label: string) => (
    <SecretText
      value={value}
      label={label}
      revealed={!!revealed[key]}
      onRevealedChange={(next) => setRevealed((current) => ({ ...current, [key]: next }))}
    />
  );

  return (
    <Box>
      {withHeader && (
        <Stack direction="row" alignItems="center" gap={1.5} sx={{ pb: 1.5 }}>
          <Box
            aria-hidden="true"
            data-hue={hueFor(title)}
            sx={(theme) => ({
              display: 'grid',
              placeItems: 'center',
              flex: 'none',
              width: 48,
              height: 48,
              borderRadius: '14px',
              bgcolor: theme.palette.hues[hueFor(title)],
              color: theme.palette.common.white,
              fontWeight: 700,
              fontSize: '1.25rem',
            })}
          >
            {Array.from(title.trim())[0]?.toLocaleUpperCase() ?? '?'}
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h5" component="h2" noWrap>
              {title}
            </Typography>
            {vault && vault.type !== 'Personal' && <VaultLabel name={vaultName} hue={vault.hue} />}
          </Box>
          {onFavoriteChange && (
            <FavoriteToggle isFavorite={isFavorite} onChange={onFavoriteChange} />
          )}
          <ItemMenu
            itemId={item.id}
            vault={vault}
            onMoveToTrash={onMoveToTrash}
            isFavorite={isFavorite}
            onFavoriteChange={onFavoriteChange}
          />
        </Stack>
      )}

      {item.isOlder && <OlderVersionAlert item={item} />}

      {username && (
        <FieldRow label={t('fieldUsername')} onCopy={() => copy(username)}>
          <Typography>{username}</Typography>
        </FieldRow>
      )}
      {password && (
        <FieldRow label={t('fieldPassword')} onCopy={() => copy(password)}>
          {secret('password', password, t('fieldPassword'))}
        </FieldRow>
      )}
      {urls.map((url, index) => {
        const href = safeWebAddress(url);
        return (
          <FieldRow
            // eslint-disable-next-line react-x/no-array-index-key
            key={index}
            label={t('fieldWebsite')}
            onCopy={() => copy(url)}
            actions={
              href && (
                <Tooltip title={t('openWebsite', { url })}>
                  <IconButton
                    component="a"
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t('openWebsite', { url })}
                  >
                    <OpenInNewRounded />
                  </IconButton>
                </Tooltip>
              )
            }
          >
            {href ? (
              <MuiLink href={href} target="_blank" rel="noopener noreferrer" underline="hover">
                {url}
              </MuiLink>
            ) : (
              <Typography>{url}</Typography>
            )}
          </FieldRow>
        );
      })}

      {customFields.length > 0 && (
        <Typography variant="subtitle2" component="h3" sx={{ pt: 2 }}>
          {t('fieldCustom')}
        </Typography>
      )}
      {customFields.map((field, index) => (
        <FieldRow
          // eslint-disable-next-line react-x/no-array-index-key
          key={index}
          label={field.name}
          onCopy={() => copy(field.value)}
        >
          {field.hidden ? (
            secret(`field-${index}`, field.value, field.name)
          ) : (
            <Typography>{field.value}</Typography>
          )}
        </FieldRow>
      ))}

      {notes && (
        <Box sx={{ pt: 2 }}>
          <Typography variant="subtitle2" component="h3">
            {t('fieldNotes')}
          </Typography>
          <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{notes}</Typography>
        </Box>
      )}

      {!fieldsOnly && (
        <>
          <Box sx={{ pt: 2 }}>
            <Typography variant="subtitle2" component="h3">
              {t('itemWhoCanSee')}
            </Typography>
            <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
              {vault && <VaultLabel name={vaultName} hue={vault.hue} />}
              <Typography variant="body2" color="text.secondary">
                {vault?.type === 'Personal'
                  ? t('itemVisibilityPersonal')
                  : t('itemVisibilityShared')}
              </Typography>
              {vault?.type === 'Shared' && (
                <MuiLink component={Link} to={`/vaults/${vault.id}`} variant="body2">
                  {t('itemSeeMembers')}
                </MuiLink>
              )}
            </Stack>
          </Box>

          <Typography variant="caption" color="text.secondary" component="p" sx={{ pt: 2 }}>
            {editedBy()}
          </Typography>
        </>
      )}

      <AppSnackbar
        open={!!result}
        severity={result === 'failed' ? 'error' : 'success'}
        onClose={dismiss}
      >
        {result === 'failed' ? t('copyFailed') : t('copiedClears', { seconds: clearSeconds })}
      </AppSnackbar>
    </Box>
  );
};
