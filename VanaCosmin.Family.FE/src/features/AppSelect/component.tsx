import { FilledInput, FormControl, InputLabel, Select, type SelectProps } from '@mui/material';

type Props = SelectProps<string | string[]>;

export const AppSelect = ({ ref, ...props }: Props) => {
  return (
    <FormControl variant="filled" fullWidth>
      <InputLabel>{props.label}</InputLabel>
      <Select {...props} input={<FilledInput ref={ref} />} fullWidth />
    </FormControl>
  );
};
