import {
  CottageRounded,
  CreditCardRounded,
  DirectionsCarRounded,
  LiveTvRounded,
  LockRounded,
  PeopleAltRounded,
  SchoolRounded,
  WorkRounded,
} from '@mui/icons-material';

export const VAULT_TILE_ICONS = {
  people: PeopleAltRounded,
  tv: LiveTvRounded,
  car: DirectionsCarRounded,
  home: CottageRounded,
  work: WorkRounded,
  card: CreditCardRounded,
  school: SchoolRounded,
  lock: LockRounded,
} as const;
