import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BrandMark } from '../component';

describe('BrandMark', () => {
  it('is decorative and swaps colours when inverted', () => {
    const { container, rerender } = render(<BrandMark />);
    const svg = container.querySelector('svg')!;

    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg.querySelector('rect')).toHaveAttribute('fill', '#0074D3');

    rerender(<BrandMark inverted size={40} />);
    expect(svg.querySelector('rect')).toHaveAttribute('fill', '#fff');
    expect(svg).toHaveAttribute('width', '40');
  });
});
