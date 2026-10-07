import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReadingControls } from './ReadingControls';
import { useReadingPrefs } from './useReadingPrefs';

function Harness() {
  const prefs = useReadingPrefs();
  return (
    <>
      <p data-testid="scale">{prefs.scale}</p>
      <ReadingControls prefs={prefs} layout="menu" />
    </>
  );
}

describe('ReadingControls', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('keeps keyboard focus on a size step once it reaches its limit', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    // The text-size panel is a disclosure that follows its trigger in tab order.
    await user.click(screen.getByRole('button', { name: 'Text size' }));
    expect(screen.getByRole('button', { name: 'Text size' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await user.tab();
    const smaller = screen.getByRole('button', { name: 'Smaller text' });
    expect(smaller).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(screen.getByTestId('scale')).toHaveTextContent('0.92');
    expect(smaller).toHaveAttribute('aria-disabled', 'true');
    expect(smaller).toHaveFocus();

    // At the limit the step is announced as unavailable and does nothing.
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('scale')).toHaveTextContent('0.92');
    expect(smaller).toHaveFocus();
  });

  it('closes the panel with Escape and returns focus to its trigger', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const trigger = screen.getByRole('button', { name: 'Text size' });
    await user.click(trigger);
    await user.tab();
    await user.keyboard('{Escape}');

    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
  });
});
