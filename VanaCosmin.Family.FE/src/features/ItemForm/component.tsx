import { zodResolver } from '@hookform/resolvers/zod';
import {
  AddRounded,
  DeleteOutlineRounded,
  FolderOutlined,
  LockOpenRounded,
  LockRounded,
  PasswordRounded,
  StarBorderRounded,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import { useEffect, useState } from 'react';
import { Controller, useFieldArray, useForm, useFormState, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useBlocker, useNavigate } from 'react-router';

import { AppButton } from '~/components/AppButton';
import { AppTextField } from '~/components/AppTextField';
import { PasswordField } from '~/components/PasswordField';
import { SettingRow } from '~/components/SettingRow';
import { StrengthMeter } from '~/components/StrengthMeter';
import { ConfirmationDialog } from '~/features/ConfirmationDialog';
import { GeneratorDialog } from '~/features/PasswordGenerator';
import { buildFolderTree, flattenFolderTree, type Folder } from '~/hooks/useFolders';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import { estimateStrength, toStrengthLevel } from '~/security/passwordStrength';

import {
  canReplaceFields,
  cardFieldTemplates,
  type ConflictField,
  differingFields,
  FORM_ITEM_TYPES,
  itemFormSchema,
  type ItemFormValues,
  mergeValues,
  TYPE_LABELS,
} from './common';
import { ConflictDialog } from './ConflictDialog';

export type SaveFailure = 'tooLarge' | 'forbidden' | 'locked' | 'folder' | 'failed';

export type SaveResult =
  | { status: 'saved'; to: string; notice?: string }
  | { status: 'conflict'; theirs: ItemFormValues }
  | { status: 'error'; reason: SaveFailure };

const FAILURE_TEXT: Record<SaveFailure, string> = {
  tooLarge: 'itemSaveTooLarge',
  forbidden: 'itemSaveForbidden',
  locked: 'itemSaveLocked',
  folder: 'itemSaveFolderGone',
  failed: 'itemSaveFailed',
};

type Props = {
  mode: 'create' | 'edit';
  initialValues: ItemFormValues;
  vaults: VaultSummary[];
  folders?: Folder[];
  onSave: (values: ItemFormValues) => Promise<SaveResult>;
  cancelTo: string;
};

const vaultName = (vault: VaultSummary, fallback: string) => vault.name ?? fallback;

export const ItemForm = ({
  mode,
  initialValues,
  vaults,
  folders = [],
  onSave,
  cancelTo,
}: Props) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const unlocked = useKeyRingUnlocked();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<SaveFailure>();
  const [conflict, setConflict] = useState<{
    mine: ItemFormValues;
    theirs: ItemFormValues;
    fields: ConflictField[];
  }>();
  const [conflictOpen, setConflictOpen] = useState(false);
  const [estimate, setEstimate] = useState<{ password: string; score: number }>();
  const [saved, setSaved] = useState<{ to: string; notice?: string }>();
  const savedTo = saved?.to;
  const [generatorOpen, setGeneratorOpen] = useState(false);

  const { control, handleSubmit, reset, setValue, getValues } = useForm<ItemFormValues>({
    mode: 'onTouched',
    resolver: zodResolver(itemFormSchema),
    defaultValues: initialValues,
  });
  const { isDirty } = useFormState({ control });
  const type = useWatch({ control, name: 'type' });
  const password = useWatch({ control, name: 'password' });
  const vaultId = useWatch({ control, name: 'vaultId' });
  const urls = useFieldArray({ control, name: 'urls' });
  const customFields = useFieldArray({ control, name: 'customFields' });
  const watchedFields = useWatch({ control, name: 'customFields' });

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !savedTo && unlocked && isDirty && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (saved)
      void navigate(saved.to, saved.notice ? { state: { notice: saved.notice } } : undefined);
  }, [saved, navigate]);

  useEffect(() => {
    if (!isDirty || savedTo) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty, savedTo]);

  useEffect(() => {
    if (type !== 'login' || !password) return;
    let current = true;
    estimateStrength(password)
      .then((result) => {
        if (current) setEstimate({ password, score: result.score });
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [type, password]);

  const cardTemplates = cardFieldTemplates({
    holder: t('cardHolder'),
    number: t('cardNumber'),
    expiry: t('cardExpiry'),
    code: t('cardCode'),
  });

  const changeType = (next: ItemFormValues['type']) => {
    const current = getValues('customFields');
    if (next === 'card' && canReplaceFields(current, cardTemplates)) {
      customFields.replace(cardTemplates);
    } else if (next !== 'card' && canReplaceFields(current, cardTemplates)) {
      customFields.replace([]);
    }
    setValue('type', next, { shouldDirty: true });
  };

  const save = async (values: ItemFormValues) => {
    setBusy(true);
    setProblem(undefined);
    const result = await onSave(values);

    if (result.status === 'saved') {
      setSaved({ to: result.to, notice: result.notice });
      return;
    }
    setBusy(false);

    if (result.status === 'error') {
      setProblem(result.reason);
      return;
    }

    const fields = differingFields(values, result.theirs);
    if (fields.length === 0) {
      await save(values);
      return;
    }
    setConflict({ mine: values, theirs: result.theirs, fields });
    setConflictOpen(true);
  };

  const submit = async (values: ItemFormValues) => {
    if (conflict) {
      setConflict({
        ...conflict,
        mine: values,
        fields: differingFields(values, conflict.theirs),
      });
      setConflictOpen(true);
      return;
    }
    await save(values);
  };

  const resolveConflict = (fromTheirs: ReadonlySet<ConflictField>) => {
    if (!conflict) return;
    const merged = mergeValues(conflict.mine, conflict.theirs, fromTheirs);
    setConflict(undefined);
    setConflictOpen(false);
    reset(merged, { keepDefaultValues: true });
    void save(merged);
  };

  const selectedVault = vaults.find((vault) => vault.id === vaultId);
  const folderOptions = flattenFolderTree(
    buildFolderTree(folders.filter((folder) => folder.vaultId === vaultId)),
  );
  const isLogin = type === 'login';
  const level = toStrengthLevel(password, estimate?.password === password ? estimate.score : 0);

  return (
    <Box sx={{ maxWidth: 720, mx: 'auto' }}>
      <Box
        component="form"
        noValidate
        onSubmit={handleSubmit(submit)}
        aria-label={t('itemFormLabel')}
      >
        {problem && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {t(FAILURE_TEXT[problem])}
          </Alert>
        )}

        <Stack spacing={2.5}>
          <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
            <Stack spacing={2.5}>
              <Controller
                name="vaultId"
                control={control}
                render={({ field, fieldState }) => (
                  <AppTextField
                    {...field}
                    onChange={(event) => {
                      field.onChange(event);
                      setValue('folderId', '', { shouldDirty: true });
                    }}
                    select
                    label={t('itemVault')}
                    fullWidth
                    disabled={busy || mode === 'edit'}
                    error={!!fieldState.error}
                    helperText={
                      fieldState.error?.message
                        ? t(fieldState.error.message)
                        : mode === 'edit'
                          ? t('itemVaultFixed')
                          : selectedVault?.type === 'Personal'
                            ? t('itemVisibilityPersonal')
                            : t('itemVisibilityShared')
                    }
                  >
                    {vaults.map((vault) => (
                      <MenuItem key={vault.id} value={vault.id}>
                        {vaultName(vault, t('vaultUnnamed'))}
                      </MenuItem>
                    ))}
                  </AppTextField>
                )}
              />

              <Controller
                name="folderId"
                control={control}
                render={({ field }) => (
                  <AppTextField
                    {...field}
                    value={
                      folderOptions.some(({ folder }) => folder.id === field.value)
                        ? field.value
                        : ''
                    }
                    select
                    label={t('itemFolder')}
                    fullWidth
                    disabled={busy}
                    helperText={t('folderTidyHint')}
                    slotProps={{
                      select: { displayEmpty: true },
                      inputLabel: { shrink: true },
                      input: {
                        startAdornment: (
                          <InputAdornment position="start">
                            <FolderOutlined fontSize="small" aria-hidden="true" />
                          </InputAdornment>
                        ),
                      },
                    }}
                  >
                    <MenuItem value="">{t('itemNoFolder')}</MenuItem>
                    {folderOptions.map(({ folder, depth }) => (
                      <MenuItem key={folder.id} value={folder.id} sx={{ pl: 2 + depth * 2 }}>
                        {folder.name ?? t('folderUnnamed')}
                      </MenuItem>
                    ))}
                  </AppTextField>
                )}
              />

              <Controller
                name="type"
                control={control}
                render={({ field }) => (
                  <ToggleButtonGroup
                    exclusive
                    fullWidth
                    color="primary"
                    size="small"
                    aria-label={t('itemType')}
                    value={field.value}
                    disabled={busy}
                    onChange={(_, next: ItemFormValues['type'] | null) => {
                      if (next) changeType(next);
                    }}
                  >
                    {FORM_ITEM_TYPES.map((option) => (
                      <ToggleButton key={option} value={option}>
                        {t(TYPE_LABELS[option])}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                )}
              />

              <Controller
                name="title"
                control={control}
                render={({ field, fieldState }) => (
                  <AppTextField
                    {...field}
                    label={t('itemTitle')}
                    required
                    fullWidth
                    autoFocus={mode === 'create'}
                    disabled={busy}
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message && t(fieldState.error.message)}
                  />
                )}
              />

              {isLogin && (
                <>
                  <Controller
                    name="username"
                    control={control}
                    render={({ field, fieldState }) => (
                      <AppTextField
                        {...field}
                        label={t('fieldUsernameOrEmail')}
                        fullWidth
                        autoComplete="off"
                        disabled={busy}
                        error={!!fieldState.error}
                        helperText={fieldState.error?.message && t(fieldState.error.message)}
                      />
                    )}
                  />
                  <Box>
                    <Controller
                      name="password"
                      control={control}
                      render={({ field, fieldState }) => (
                        <PasswordField
                          {...field}
                          mono
                          label={t('fieldPassword')}
                          fullWidth
                          autoComplete="new-password"
                          disabled={busy}
                          error={!!fieldState.error}
                          helperText={fieldState.error?.message && t(fieldState.error.message)}
                        />
                      )}
                    />
                    <StrengthMeter level={level} />
                    <Button
                      size="small"
                      startIcon={<PasswordRounded />}
                      disabled={busy}
                      onClick={() => setGeneratorOpen(true)}
                      sx={{ mt: 0.5 }}
                    >
                      {t('itemGeneratePassword')}
                    </Button>
                  </Box>

                  {urls.fields.map((row, index) => (
                    <Stack key={row.id} direction="row" alignItems="flex-start" gap={0.5}>
                      <Controller
                        name={`urls.${index}.value`}
                        control={control}
                        render={({ field, fieldState }) => (
                          <AppTextField
                            {...field}
                            label={t('fieldWebsite')}
                            fullWidth
                            type="url"
                            autoComplete="off"
                            disabled={busy}
                            error={!!fieldState.error}
                            helperText={fieldState.error?.message && t(fieldState.error.message)}
                          />
                        )}
                      />
                      {urls.fields.length > 1 && (
                        <Tooltip title={t('itemWebsiteRemove')}>
                          <IconButton
                            aria-label={t('itemWebsiteRemove')}
                            disabled={busy}
                            onClick={() => urls.remove(index)}
                            sx={{ mt: 0.5 }}
                          >
                            <DeleteOutlineRounded />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Stack>
                  ))}
                  <Box>
                    <AppButton
                      variant="text"
                      startIcon={<AddRounded />}
                      disabled={busy || urls.fields.length >= 20}
                      onClick={() => urls.append({ value: '' })}
                    >
                      {t('itemWebsiteAdd')}
                    </AppButton>
                  </Box>
                </>
              )}

              {type === 'card' && (
                <Typography variant="body2" color="text.secondary">
                  {t('itemCardHelp')}
                </Typography>
              )}

              <Controller
                name="notes"
                control={control}
                render={({ field, fieldState }) => (
                  <AppTextField
                    {...field}
                    label={t('fieldNotes')}
                    fullWidth
                    multiline
                    minRows={3}
                    disabled={busy}
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message && t(fieldState.error.message)}
                  />
                )}
              />
            </Stack>
          </Paper>

          <Box component="section" aria-labelledby="item-custom-fields">
            <Typography variant="h6" component="h2" id="item-custom-fields" sx={{ mb: 1 }}>
              {t('fieldCustom')}
            </Typography>
            <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
              <Stack spacing={2.5}>
                {customFields.fields.map((row, index) => {
                  const hidden = watchedFields[index]?.hidden ?? false;
                  return (
                    <Stack
                      key={row.id}
                      role="group"
                      aria-label={t('customFieldGroup', { number: index + 1 })}
                      direction="row"
                      alignItems="flex-start"
                      gap={0.5}
                    >
                      <Stack spacing={1.5} sx={{ flex: 1, minWidth: 0 }}>
                        <Controller
                          name={`customFields.${index}.name`}
                          control={control}
                          render={({ field, fieldState }) => (
                            <AppTextField
                              {...field}
                              label={t('customFieldName')}
                              fullWidth
                              autoComplete="off"
                              disabled={busy}
                              error={!!fieldState.error}
                              helperText={fieldState.error?.message && t(fieldState.error.message)}
                            />
                          )}
                        />
                        <Controller
                          name={`customFields.${index}.value`}
                          control={control}
                          render={({ field, fieldState }) => {
                            const shared = {
                              ...field,
                              label: t('customFieldValue'),
                              fullWidth: true,
                              autoComplete: 'off',
                              disabled: busy,
                              error: !!fieldState.error,
                              helperText: fieldState.error?.message && t(fieldState.error.message),
                            };
                            return hidden ? (
                              <PasswordField mono {...shared} />
                            ) : (
                              <AppTextField {...shared} />
                            );
                          }}
                        />
                      </Stack>
                      <Controller
                        name={`customFields.${index}.hidden`}
                        control={control}
                        render={({ field }) => {
                          const label = t('customFieldHidden');
                          return (
                            <Tooltip title={label}>
                              <IconButton
                                aria-label={label}
                                aria-pressed={field.value}
                                color={field.value ? 'primary' : 'default'}
                                disabled={busy}
                                onClick={() => field.onChange(!field.value)}
                              >
                                {field.value ? <LockRounded /> : <LockOpenRounded />}
                              </IconButton>
                            </Tooltip>
                          );
                        }}
                      />
                      <Tooltip title={t('customFieldRemove')}>
                        <IconButton
                          aria-label={t('customFieldRemove')}
                          disabled={busy}
                          onClick={() => customFields.remove(index)}
                        >
                          <DeleteOutlineRounded />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  );
                })}
                <Box>
                  <AppButton
                    variant="text"
                    startIcon={<AddRounded />}
                    disabled={busy || customFields.fields.length >= 50}
                    onClick={() => customFields.append({ name: '', value: '', hidden: false })}
                  >
                    {t('customFieldAdd')}
                  </AppButton>
                </Box>
              </Stack>
            </Paper>
          </Box>

          <Paper variant="outlined" component="ul" sx={{ m: 0, p: 0, listStyle: 'none' }}>
            <Controller
              name="favorite"
              control={control}
              render={({ field }) => (
                <SettingRow
                  icon={<StarBorderRounded />}
                  title={t('itemFavoriteSwitch')}
                  description={t('itemFavoriteSwitchText')}
                  action={
                    <Switch
                      checked={field.value}
                      disabled={busy}
                      onChange={(event) => field.onChange(event.target.checked)}
                      slotProps={{ input: { role: 'switch', 'aria-label': t('favoriteAdd') } }}
                    />
                  }
                />
              )}
            />
          </Paper>

          <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} gap={1.5}>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 0.5 }}
            >
              <LockRounded aria-hidden="true" sx={{ fontSize: 16 }} />
              {t('itemEncryptedNote')}
            </Typography>
            <Button component={Link} to={cancelTo} variant="text" color="inherit">
              {t('cancel')}
            </Button>
            <AppButton
              type="submit"
              disabled={busy}
              startIcon={busy ? <CircularProgress size={18} color="inherit" /> : undefined}
            >
              {busy ? t('itemSaving') : t('itemSave')}
            </AppButton>
          </Stack>
        </Stack>
      </Box>

      <ConfirmationDialog
        open={blocker.state === 'blocked'}
        onCancel={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
        confirmBtnLabel={t('itemDiscard')}
        confirmBtnColor="error"
      >
        {t('itemDiscardText')}
      </ConfirmationDialog>

      <GeneratorDialog
        open={generatorOpen}
        onClose={() => setGeneratorOpen(false)}
        onUse={(secret) =>
          setValue('password', secret, {
            shouldDirty: true,
            shouldTouch: true,
            shouldValidate: true,
          })
        }
      />

      {conflict && (
        <ConflictDialog
          open={conflictOpen}
          mine={conflict.mine}
          theirs={conflict.theirs}
          fields={conflict.fields}
          onResolve={resolveConflict}
          onClose={() => setConflictOpen(false)}
        />
      )}
    </Box>
  );
};
