import { LockOpenRounded } from '@mui/icons-material';
import { Box, Button, Skeleton } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router';

import { EmptyState } from '~/components/EmptyState';
import { AppPage } from '~/features/AppShell';
import { OlderVersionAlert } from '~/features/ItemDetails';
import { emptyValues, ItemForm, valuesFromPayload } from '~/features/ItemForm';
import { useAllDecryptedItems, type VaultItem } from '~/features/VaultData';
import { useFolders } from '~/hooks/useFolders';
import { useVaultSummaries } from '~/hooks/useVaultSummaries';

import { useSaveItem } from './useSaveItem';

const Loading = () => {
  const { t } = useTranslation();
  return (
    <Box aria-busy="true" aria-label={t('itemLoading')} sx={{ maxWidth: 720, mx: 'auto' }}>
      <Skeleton height={56} />
      <Skeleton height={56} />
      <Skeleton height={56} />
    </Box>
  );
};

const NewItem = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const { vaults, isLoading } = useVaultSummaries();
  const { createItem } = useSaveItem();

  const writable = vaults.filter((vault) => vault.permission !== 'View');
  const { folders, isLoading: foldersLoading } = useFolders(writable.map((vault) => vault.id));
  const wanted = searchParams.get('vault');
  const initialVault =
    writable.find((vault) => vault.id === wanted) ??
    writable.find((vault) => vault.type === 'Personal') ??
    writable[0];
  const initialFolder = folders.find(
    (folder) => folder.id === searchParams.get('folder') && folder.vaultId === initialVault?.id,
  );

  return (
    <AppPage title={t('screenNewItem')} backTo="/items">
      {isLoading || foldersLoading ? (
        <Loading />
      ) : !initialVault ? (
        <EmptyState
          art={<LockOpenRounded sx={{ fontSize: 48 }} />}
          title={t('itemNoWritableVaultTitle')}
          description={t('itemNoWritableVaultText')}
          actions={
            <Button component={Link} to="/items" variant="outlined">
              {t('itemBackToList')}
            </Button>
          }
        />
      ) : (
        <ItemForm
          mode="create"
          initialValues={emptyValues(initialVault.id, 'login', initialFolder?.id)}
          vaults={writable}
          folders={folders}
          onSave={createItem}
          cancelTo="/items"
        />
      )}
    </AppPage>
  );
};

const ExistingItem = ({ itemId }: { itemId: string }) => {
  const { t } = useTranslation();
  const data = useAllDecryptedItems();
  const { editItem } = useSaveItem();
  const [opened, setOpened] = useState<VaultItem>();

  const found = data.items.find((item) => item.id === itemId);
  if (!opened && found?.status === 'ok') setOpened(found);

  const vaultId = (opened ?? found)?.vaultId;
  const { folders } = useFolders(vaultId ? [vaultId] : []);
  const permission = data.vaults.find((vault) => vault.id === vaultId)?.permission;
  const back = `/items/${itemId}`;

  const unavailable = (title: string, text: string) => (
    <EmptyState
      art={<LockOpenRounded sx={{ fontSize: 48 }} />}
      title={t(title)}
      description={t(text)}
      actions={
        <Button component={Link} to="/items" variant="outlined">
          {t('itemBackToList')}
        </Button>
      }
    />
  );

  return (
    <AppPage title={t('screenEditItem')} backTo={back}>
      {opened ? (
        permission === 'View' ? (
          unavailable('itemCannotEditTitle', 'itemCannotEditText')
        ) : (
          <>
            {found?.status === 'ok' && found.isOlder && (
              <Box sx={{ maxWidth: 720, mx: 'auto' }}>
                <OlderVersionAlert item={found} />
              </Box>
            )}
            <ItemForm
              key={opened.id}
              mode="edit"
              initialValues={valuesFromPayload(
                opened.payload,
                opened.vaultId,
                opened.folderId,
                opened.isFavorite,
              )}
              vaults={data.vaults.filter((vault) => vault.id === opened.vaultId)}
              folders={folders}
              onSave={(values) => editItem(opened.source, values)}
              cancelTo={back}
            />
          </>
        )
      ) : data.isLoading ? (
        <Loading />
      ) : found ? (
        unavailable('itemDamagedTitle', 'itemDamagedText')
      ) : (
        unavailable('itemNotFoundTitle', 'itemNotFoundText')
      )}
    </AppPage>
  );
};

export const EditItem = () => {
  const { itemId } = useParams();
  return itemId ? <ExistingItem key={itemId} itemId={itemId} /> : <NewItem />;
};
