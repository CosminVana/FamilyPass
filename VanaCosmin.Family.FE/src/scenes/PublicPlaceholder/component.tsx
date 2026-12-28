import { Button, Container, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

type Props = {
  title: string;
  screen: string;
  backTo?: string;
};

export const PublicPlaceholder = ({ title, screen, backTo = '/login' }: Props) => {
  const { t } = useTranslation();

  return (
    <Container component="main" maxWidth="sm">
      <Stack spacing={2} sx={{ minHeight: '100dvh', py: 6 }} justifyContent="center">
        <Typography variant="h4" component="h1" color="primary.dark">
          {t(title)}
        </Typography>
        <Typography color="text.secondary">{t('placeholderText', { screen })}</Typography>
        <div>
          <Button component={Link} to={backTo} variant="outlined">
            {t('back')}
          </Button>
        </div>
      </Stack>
    </Container>
  );
};
