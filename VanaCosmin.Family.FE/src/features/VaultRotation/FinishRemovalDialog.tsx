import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';

import { ConfirmationDialog } from '~/features/ConfirmationDialog';

import type { PreviewPerson, RemovalPreview } from './preview';

type Props = {
  preview: RemovalPreview;
  onCancel: () => void;
  onConfirm: () => void;
};

export const FinishRemovalDialog = ({ preview, onCancel, onConfirm }: Props) => {
  const { t } = useTranslation();
  const namesOf = (people: readonly PreviewPerson[]) =>
    people
      .map((person) => {
        const name = person.name ?? t('rotationUnknownPerson');
        return person.isSelf ? t('vaultMemberYou', { name }) : name;
      })
      .join(', ');

  const lines = [
    t('rotationConfirmReceive', { names: namesOf(preview.receiving) }),
    preview.losing.length > 0
      ? t('rotationConfirmLose', { names: namesOf(preview.losing) })
      : t('rotationConfirmLoseNobody'),
    ...(preview.waiting.length > 0
      ? [t('rotationConfirmWaiting', { names: namesOf(preview.waiting) })]
      : []),
    t('rotationConfirmCheck'),
  ];

  return (
    <ConfirmationDialog
      open
      confirmBtnLabel={t('rotationConfirmButton')}
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      {lines.map((line) => (
        <Box key={line} component="span" sx={{ display: 'block', mb: 1 }}>
          {line}
        </Box>
      ))}
    </ConfirmationDialog>
  );
};
