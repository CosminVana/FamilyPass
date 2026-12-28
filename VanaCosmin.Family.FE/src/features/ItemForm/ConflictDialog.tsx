import {
  Box,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppButton } from '~/components/AppButton';

import { type ConflictField, type ItemFormValues, toPayload, TYPE_LABELS } from './common';

type Choice = 'mine' | 'theirs';

type Props = {
  open: boolean;
  mine: ItemFormValues;
  theirs: ItemFormValues;
  fields: ConflictField[];
  onResolve: (fromTheirs: ReadonlySet<ConflictField>) => void;
  onClose: () => void;
};

const FIELD_LABELS: Record<ConflictField, string> = {
  type: 'itemType',
  title: 'itemTitle',
  username: 'fieldUsername',
  password: 'fieldPassword',
  urls: 'fieldWebsite',
  notes: 'fieldNotes',
  customFields: 'fieldCustom',
};

const MASK = '••••••••';

export const ConflictDialog = ({ open, mine, theirs, fields, onResolve, onClose }: Props) => {
  const { t } = useTranslation();
  const [choices, setChoices] = useState<Partial<Record<ConflictField, Choice>>>({});
  const [showSecrets, setShowSecrets] = useState(false);

  const preview = (field: ConflictField, values: ItemFormValues): string => {
    const payload = toPayload(values);
    switch (field) {
      case 'type':
        return t(TYPE_LABELS[payload.type]);
      case 'password':
        return payload.password ? (showSecrets ? payload.password : MASK) : t('conflictEmpty');
      case 'urls':
        return payload.urls.length > 0 ? payload.urls.join('\n') : t('conflictEmpty');
      case 'customFields':
        return payload.customFields.length > 0
          ? payload.customFields
              .map((f) => `${f.name}: ${f.hidden && !showSecrets ? MASK : f.value}`)
              .join('\n')
          : t('conflictEmpty');
      default:
        return payload[field] || t('conflictEmpty');
    }
  };

  const choiceOf = (field: ConflictField): Choice => choices[field] ?? 'mine';
  const resolve = (fromTheirs: ConflictField[]) => onResolve(new Set(fromTheirs));

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth scroll="paper">
      <DialogTitle>{t('conflictTitle')}</DialogTitle>
      <DialogContent dividers>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          {t('conflictText')}
        </Typography>
        <FormControlLabel
          sx={{ mb: 1 }}
          control={
            <Switch checked={showSecrets} onChange={(_, checked) => setShowSecrets(checked)} />
          }
          label={t('conflictShowSecrets')}
        />
        <Stack spacing={2.5}>
          {fields.map((field) => (
            <Box key={field} component="fieldset" sx={{ border: 0, m: 0, p: 0, minWidth: 0 }}>
              <FormLabel component="legend" sx={{ mb: 0.5 }}>
                {t(FIELD_LABELS[field])}
              </FormLabel>
              <RadioGroup
                aria-label={t(FIELD_LABELS[field])}
                value={choiceOf(field)}
                onChange={(_, value) =>
                  setChoices((current) => ({ ...current, [field]: value as Choice }))
                }
              >
                {(['mine', 'theirs'] as const).map((side) => (
                  <FormControlLabel
                    key={side}
                    value={side}
                    sx={{ alignItems: 'flex-start' }}
                    control={<Radio />}
                    label={
                      <Box sx={{ pt: 1 }}>
                        <Typography variant="caption" color="text.secondary" component="div">
                          {t(side === 'mine' ? 'conflictMine' : 'conflictTheirs')}
                        </Typography>
                        <Typography
                          sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
                          component="div"
                        >
                          {preview(field, side === 'mine' ? mine : theirs)}
                        </Typography>
                      </Box>
                    }
                  />
                ))}
              </RadioGroup>
            </Box>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
        <AppButton variant="text" color="inherit" onClick={onClose}>
          {t('cancel')}
        </AppButton>
        <Box sx={{ flex: 1 }} />
        <AppButton variant="outlined" onClick={() => resolve([])}>
          {t('conflictKeepMine')}
        </AppButton>
        <AppButton variant="outlined" onClick={() => resolve([...fields])}>
          {t('conflictTakeTheirs')}
        </AppButton>
        <AppButton onClick={() => resolve(fields.filter((field) => choiceOf(field) === 'theirs'))}>
          {t('conflictApply')}
        </AppButton>
      </DialogActions>
    </Dialog>
  );
};
