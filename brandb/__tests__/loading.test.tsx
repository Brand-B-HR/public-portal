import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ApplySkeleton, JobsSkeleton } from '@/components/Loading';

/**
 * The shared placeholders. What is worth holding still here is not how the bars look but what a
 * screen reader is told: the bars themselves say nothing, so the label has to, and every page that
 * waits goes through the same component rather than remembering this for itself.
 */
describe('loading placeholders', () => {
  it('announces the wait politely and hides the bars from a screen reader', () => {
    const { container } = render(<JobsSkeleton />);

    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(region).toHaveTextContent('Loading jobs…');

    // Grey bars are nothing to read out; the label stands in for them.
    expect(container.querySelector('[aria-hidden="true"] .ld-bar')).not.toBeNull();
  });

  it('lets a page say what it is waiting for', () => {
    render(<JobsSkeleton label="Loading open roles…" />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading open roles…');
  });

  it('shapes the apply wait like the page that is coming', () => {
    const { container } = render(<ApplySkeleton />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading this role…');
    // The role above, the form below — not one undifferentiated block.
    expect(container.querySelectorAll('.ld-card').length).toBe(2);
    expect(container.querySelectorAll('.ld-field').length).toBe(3);
  });
});
