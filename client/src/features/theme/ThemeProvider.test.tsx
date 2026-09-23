import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider } from './ThemeProvider';
import { useTheme } from './useTheme';

/**
 * Component-level coverage of theme persistence and system-preference
 * tracking (docs/UI-UX.md §14; Phase 14).
 *
 * This is exactly the kind of stateful browser-API logic that is cheap to get
 * subtly wrong (a stale closure over `matchMedia`, a `localStorage` write
 * that throws in private mode) and cheap to prove correct with a component
 * test — no need for a browser automation framework to exercise it.
 */

const STORAGE_KEY = 'ccc.theme';

type Listener = (event: MediaQueryListEvent) => void;

function mockMatchMedia(initiallyDark: boolean) {
  let matches = initiallyDark;
  const listeners = new Set<Listener>();

  const mql = {
    get matches() {
      return matches;
    },
    media: '(prefers-color-scheme: dark)',
    addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
  };

  window.matchMedia = vi.fn().mockReturnValue(mql);

  return {
    fireSystemChange(next: boolean) {
      matches = next;
      act(() => {
        for (const listener of listeners) {
          listener({ matches: next } as MediaQueryListEvent);
        }
      });
    },
  };
}

function Probe() {
  const { preference, resolved, setPreference } = useTheme();
  return (
    <div>
      <span data-testid="preference">{preference}</span>
      <span data-testid="resolved">{resolved}</span>
      <button onClick={() => setPreference('dark')}>dark</button>
      <button onClick={() => setPreference('light')}>light</button>
      <button onClick={() => setPreference('system')}>system</button>
    </div>
  );
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ThemeProvider: initial resolution', () => {
  it('defaults to "system" with no stored preference', () => {
    mockMatchMedia(false);
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('preference')).toHaveTextContent('system');
  });

  it('resolves to dark when the system prefers dark and no override is stored', () => {
    mockMatchMedia(true);
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('resolves to light when the system prefers light', () => {
    mockMatchMedia(false);
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('resolved')).toHaveTextContent('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('reads a previously stored explicit preference instead of following the system', () => {
    localStorage.setItem(STORAGE_KEY, 'dark');
    mockMatchMedia(false); // system says light — the stored override wins

    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('preference')).toHaveTextContent('dark');
    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
  });

  it('falls back to "system" for a corrupted stored value', () => {
    localStorage.setItem(STORAGE_KEY, 'not-a-real-theme');
    mockMatchMedia(false);

    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('preference')).toHaveTextContent('system');
  });
});

describe('ThemeProvider: explicit choice', () => {
  it('setPreference("dark") applies immediately and persists', async () => {
    mockMatchMedia(false);
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'dark' }));

    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBe('dark');
  });

  it('an explicit choice stops following the system', async () => {
    const media = mockMatchMedia(false);
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'light' }));
    media.fireSystemChange(true); // system flips to dark

    // The explicit "light" choice is not overridden by the system changing.
    expect(screen.getByTestId('resolved')).toHaveTextContent('light');
  });

  it('returning to "system" resumes following the OS setting live', async () => {
    const media = mockMatchMedia(false);
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'dark' }));
    await user.click(screen.getByRole('button', { name: 'system' }));
    expect(screen.getByTestId('resolved')).toHaveTextContent('light');

    media.fireSystemChange(true);
    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');
  });

  it('does not crash when localStorage throws (private browsing)', async () => {
    mockMatchMedia(false);
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError');
    });
    const user = userEvent.setup();

    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );

    await expect(user.click(screen.getByRole('button', { name: 'dark' }))).resolves.not.toThrow();
    // The in-memory preference still applied even though persistence failed.
    expect(screen.getByTestId('resolved')).toHaveTextContent('dark');

    setItemSpy.mockRestore();
  });
});

describe('useTheme', () => {
  it('throws a clear error when used outside a ThemeProvider', () => {
    // Swallow the expected React error-boundary console noise for this case.
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    function Orphan() {
      useTheme();
      return null;
    }

    expect(() => render(<Orphan />)).toThrow('useTheme must be used inside <ThemeProvider>.');

    consoleSpy.mockRestore();
  });
});
