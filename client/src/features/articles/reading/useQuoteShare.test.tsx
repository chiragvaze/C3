import { useRef } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastProvider } from '../../../components/ui/toast/ToastProvider';
import { useQuoteShare } from './useQuoteShare';

/**
 * With nothing selected, "Share a quote" must explain how to choose a passage
 * — announced through the toast live region — and never share anything that
 * the reader did not select.
 */
function Harness() {
  const body = useRef<HTMLDivElement>(null);
  const { quote, share } = useQuoteShare(body, 'Ownership in Rust');
  return (
    <>
      <div ref={body}>
        <p>Every value has exactly one owner in Rust.</p>
      </div>
      <p data-testid="quote">{quote ?? 'none'}</p>
      <button type="button" onClick={() => void share()}>
        Share a quote
      </button>
    </>
  );
}

describe('useQuoteShare', () => {
  it('guides the reader instead of sharing when no passage is selected', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );

    expect(screen.getByTestId('quote')).toHaveTextContent('none');
    await user.click(screen.getByRole('button', { name: 'Share a quote' }));

    expect(screen.getByRole('status')).toHaveTextContent('Select a passage to quote');
    expect(screen.getByRole('status')).toHaveTextContent('Shift + arrow keys');
  });
});
