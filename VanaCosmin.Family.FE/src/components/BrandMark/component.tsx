type Props = {
  inverted?: boolean;
  size?: number;
};

export const BrandMark = ({ inverted = false, size = 32 }: Props) => {
  const tile = inverted ? '#fff' : '#0074D3';
  const mark = inverted ? '#0074D3' : '#fff';
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill={tile} />
      <circle cx="16" cy="13.2" r="4.6" fill={mark} />
      <path d="M13.5 15.6h5l1.5 8.6h-8z" fill={mark} />
      <circle cx="25" cy="7" r="3" fill="#F26529" />
    </svg>
  );
};
