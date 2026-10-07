import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShareMenu } from './ShareMenu';

/**
 * The Share menu is the keyboard path to quote sharing (the floating action
 * over a selection is pointer-only), so it has to behave as a real menu
 * button: focus moves in on open, arrows move between items, Escape returns
 * focus to the trigger.
 */
function renderMenu(quote?: { text: string | null; onShare: () => void }) {
  return render(
    <ShareMenu
      title="Ownership in Rust"
      url="https://c3.test/articles/ownership"
      variant="rail"
      {...(quote ? { quote } : {})}
    />,
  );
}

describe('ShareMenu', () => {
  it('opens from the keyboard with focus on the first item, and Escape returns focus', async () => {
    const user = userEvent.setup();
    renderMenu({ text: null, onShare: vi.fn() });

    await user.tab();
    const trigger = screen.getByRole('button', { name: 'Share this article' });
    expect(trigger).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(screen.getByRole('menu', { name: 'Share this article' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Copy link' })).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: /Share a quote/ })).toHaveFocus();

    await user.keyboard('{End}');
    expect(screen.getAllByRole('menuitem').at(-1)).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Copy link' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('explains how to choose a quote when nothing is selected', async () => {
    const user = userEvent.setup();
    const onShare = vi.fn();
    renderMenu({ text: null, onShare });

    await user.click(screen.getByRole('button', { name: 'Share this article' }));
    const item = screen.getByRole('menuitem', { name: /Share a quote/ });
    expect(item).toHaveAccessibleDescription('Select a passage in the article first');

    // Still actionable, so the page can explain how to select a passage.
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onShare).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('shows the selected passage it is about to share', async () => {
    const user = userEvent.setup();
    const onShare = vi.fn();
    renderMenu({ text: 'One owner, many readers, or one writer.', onShare });

    await user.click(screen.getByRole('button', { name: 'Share this article' }));
    const item = screen.getByRole('menuitem', { name: /Share a quote/ });
    expect(item).toHaveAccessibleDescription('“One owner, many readers, or one writer.”');

    await user.click(item);
    expect(onShare).toHaveBeenCalledOnce();
  });

  it('offers no quote item where the page does not support quoting', async () => {
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: 'Share this article' }));
    expect(screen.queryByRole('menuitem', { name: /Share a quote/ })).not.toBeInTheDocument();
  });
});
