import { Box } from '@mui/material';

type Props = {
  value: string;
  label: string;
};

export const Fingerprint = ({ value, label }: Props) => {
  const groups = value.trim().split(/\s+/);

  return (
    <Box
      component="ul"
      aria-label={label}
      sx={(theme) => ({
        display: 'grid',
        gridTemplateColumns: 'repeat(2, auto)',
        justifyContent: 'center',
        gap: '10px 20px',
        m: 0,
        px: 1.5,
        py: 2.5,
        listStyle: 'none',
        borderRadius: 1,
        bgcolor: theme.palette.background.default,
        ...theme.typography.secret,
        fontSize: 19,
        letterSpacing: '0.06em',
        color: theme.palette.text.primary,
        '@media (min-width: 420px)': { gridTemplateColumns: 'repeat(4, auto)' },
      })}
    >
      {groups.map((group, index) => (
        // eslint-disable-next-line react-x/no-array-index-key
        <li key={index}>{group}</li>
      ))}
    </Box>
  );
};
