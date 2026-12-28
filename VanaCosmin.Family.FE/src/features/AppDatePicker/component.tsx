import { DatePicker, type DatePickerProps } from '@mui/x-date-pickers';

type Props = DatePickerProps;

export const AppDatePicker = (props: Props) => (
  <DatePicker
    {...props}
    format="DD/MM/YYYY"
    sx={{
      ...(!props.label
        ? {
            ...props.sx,
            '& .MuiPickersInputBase-sectionsContainer': {
              py: 0,
              my: 1,
              minHeight: '2.44rem',
            },
          }
        : {
            ...props.sx,
            '& .MuiPickersInputBase-sectionsContainer': {
              paddingTop: '24px',
              paddingBottom: '9px',
            },
          }),
      width: '100%',
    }}
  />
);
