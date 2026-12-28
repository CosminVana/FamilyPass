import { StarBorderRounded, StarRounded } from '@mui/icons-material';
import { IconButton, type IconButtonProps, Tooltip } from '@mui/material';
import { useTranslation } from 'react-i18next';

type Props = {
  isFavorite: boolean;
  onChange: (isFavorite: boolean) => void;
  itemTitle?: string;
  edge?: IconButtonProps['edge'];
};

export const FavoriteToggle = ({ isFavorite, onChange, itemTitle, edge }: Props) => {
  const { t } = useTranslation();
  const label = itemTitle
    ? t(isFavorite ? 'favoriteRemoveFor' : 'favoriteAddFor', { title: itemTitle })
    : t(isFavorite ? 'favoriteRemove' : 'favoriteAdd');

  return (
    <Tooltip title={label}>
      <IconButton
        aria-label={label}
        edge={edge}
        onClick={() => onChange(!isFavorite)}
        sx={(theme) => ({ color: isFavorite ? theme.palette.hues.ember : undefined })}
      >
        {isFavorite ? <StarRounded /> : <StarBorderRounded />}
      </IconButton>
    </Tooltip>
  );
};
