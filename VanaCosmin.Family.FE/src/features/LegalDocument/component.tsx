import {
  Alert,
  Box,
  Container,
  Link,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router';

import { BrandMark } from '~/components/BrandMark';
import { OPERATOR_CONTACT, OPERATOR_NAME } from '~/config';
import { formatDateToEULocale } from '~/localization';

import {
  LEGAL_PAGES,
  type LegalBlock,
  type LegalDocumentName,
  type LegalSection,
  type LegalTable,
  operatorDetails,
} from './common';

const TextTable = ({ columns, rows }: LegalTable) => (
  <TableContainer component={Paper} variant="outlined">
    <Table>
      <TableHead>
        <TableRow>
          {columns.map((column) => (
            <TableCell key={column} sx={{ width: `${100 / columns.length}%`, fontWeight: 700 }}>
              {column}
            </TableCell>
          ))}
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map(([first, ...rest]) => (
          <TableRow key={first} sx={{ verticalAlign: 'top' }}>
            <TableCell component="th" scope="row">
              {first}
            </TableCell>
            {rest.map((cell) => (
              <TableCell key={cell}>{cell}</TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </TableContainer>
);

const Block = ({ block }: { block: LegalBlock }) => {
  if (typeof block === 'string') return <Typography>{block}</Typography>;
  if ('table' in block) return <TextTable {...block.table} />;
  return (
    <Stack component="ul" spacing={1} sx={{ m: 0, pl: 3 }}>
      {block.list.map((item) => (
        <Typography key={item} component="li">
          {item}
        </Typography>
      ))}
    </Stack>
  );
};

const operator = operatorDetails(OPERATOR_NAME, OPERATOR_CONTACT);

export const LegalDocument = ({ name }: { name: LegalDocumentName }) => {
  const { t } = useTranslation();
  const { t: text } = useTranslation(name);
  const { title, other } = LEGAL_PAGES[name];
  const sections = text('sections', { returnObjects: true }) as unknown as LegalSection[];

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [name]);

  return (
    <Container component="main" maxWidth="md" sx={{ py: { xs: 3, md: 6 } }}>
      <Stack spacing={4}>
        <Link
          component={RouterLink}
          to="/"
          underline="none"
          color="text.primary"
          sx={{ display: 'flex', alignItems: 'center', gap: 1.25, alignSelf: 'flex-start' }}
        >
          <BrandMark />
          <Typography component="span" sx={{ fontSize: '1.125rem', fontWeight: 700 }}>
            {t('appName')}
          </Typography>
        </Link>
        <Stack spacing={2}>
          <Box>
            <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
              {t(title)}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {t('legalLastChanged', {
                date: formatDateToEULocale(text('lastChanged'), {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                  timeZone: 'UTC',
                }),
              })}
            </Typography>
          </Box>
          <Typography>{text('intro')}</Typography>
          {operator ? (
            <Typography>{t('legalOperator', { ...operator })}</Typography>
          ) : (
            <Alert severity="warning">{t('legalOperatorMissing')}</Alert>
          )}
        </Stack>
        {sections.map(({ id, title: heading, blocks }) => (
          <Stack key={id} component="section" aria-labelledby={id} spacing={1.5}>
            <Typography id={id} variant="h6" component="h2">
              {heading}
            </Typography>
            {blocks.map((block) => (
              <Block key={JSON.stringify(block)} block={block} />
            ))}
          </Stack>
        ))}
        <Link component={RouterLink} to={LEGAL_PAGES[other].path} sx={{ alignSelf: 'flex-start' }}>
          {t(LEGAL_PAGES[other].title)}
        </Link>
      </Stack>
    </Container>
  );
};
