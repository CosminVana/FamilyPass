import { Button, type ButtonProps } from '@mui/material';

type Props = ButtonProps;

export const AppButton = (props: Props) => {
  return <Button size="medium" variant="contained" {...props} />;
};
