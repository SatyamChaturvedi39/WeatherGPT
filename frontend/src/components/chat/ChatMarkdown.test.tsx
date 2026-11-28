import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ChatMarkdown } from './ChatMarkdown';

describe('ChatMarkdown', () => {
  it('renders headings, blockquotes, lists, inline bold/italic, and HTML tables instead of raw syntax', () => {
    const md = [
      '### ✈️ Flight Assessment',
      '',
      '> bilingual line',
      '',
      '---',
      '',
      '• **Item One:** *clear* weather with `26.5°C`',
      '',
      '| Date | Risk | Hazard |',
      '| :--- | :--- | :--- |',
      '| **2026-12-01** | Low | Nominal |',
    ].join('\n');

    const { container } = render(<ChatMarkdown content={md} />);
    expect(screen.getByText('✈️ Flight Assessment')).toBeInTheDocument();
    expect(screen.getByText('bilingual line')).toBeInTheDocument();
    expect(screen.getByText('Item One:')).toBeInTheDocument();
    expect(container.querySelector('table')).not.toBeNull();
    expect(container.querySelectorAll('th')).toHaveLength(3);
    expect(screen.getByText('2026-12-01')).toBeInTheDocument();
    // Should not leave raw markdown dividers or pipe separators rendered as literal text
    expect(container.textContent).not.toContain('###');
    expect(container.textContent).not.toContain('| :--- |');
  });
});
