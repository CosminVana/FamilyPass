import { ConstructionRounded } from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { generatePath, useParams } from 'react-router';

import { EmptyState } from '~/components/EmptyState';
import { AppPage } from '~/features/AppShell';

type Props = {
  title: string;
  screen: string;
  backTo?: string;
};

export const Placeholder = ({ title, screen, backTo }: Props) => {
  const { t } = useTranslation();
  const params = useParams();

  return (
    <AppPage title={t(title)} backTo={backTo && generatePath(backTo, params)}>
      <EmptyState
        art={<ConstructionRounded sx={{ fontSize: 48 }} />}
        title={t('placeholderTitle')}
        description={t('placeholderText', { screen })}
      />
    </AppPage>
  );
};
