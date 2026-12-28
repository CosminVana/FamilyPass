import { TextField, type TextFieldProps } from '@mui/material';

type Props = TextFieldProps;

export const AppTextField = ({ ref, ...props }: Props) => {
  return (
    <TextField
      variant="filled"
      size="small"
      {...props}
      slotProps={{
        ...props.slotProps,
        input: {
          ref,
          ...props.slotProps?.input,
        },
      }}
    />
  );
};
