import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import * as articleApi from '../articles/article.api';
import * as discoveryApi from '../discovery/discovery.api';
import type { Category, PublicArticleSummary } from '../articles/article.types';
import type { UserSearchResult } from '../discovery/discovery.types';
import { useAuth } from '../auth/useAuth';
import { useTheme } from '../theme/useTheme';
import { Icon, type IconName } from '../../components/ui/Icon';
import { Avatar } from '../../components/ui/Avatar';
import { Kbd } from '../../components/ui/Kbd';
import { Spinner } from '../../components/ui/Spinner';
import {
  ACCOUNT_LINKS,
  ADMIN_LINKS,
  DISCOVER_LINKS,
  FEED_LINK,
  REVIEWER_LINKS,
  isAdminRole,
  isReviewerRole,
  profilePath,
} from '../../layouts/navigation';

/**
 * The ⌘K / Ctrl+K command palette.
 *
 * One field that finds articles, people and categories and jumps anywhere in
 * the product. Every result comes from an existing public endpoint
 * (`GET /explore`, `GET /users/search`, `GET /categories` — docs/API.md §15),
 * so the palette can show nothing a reader could not already find on Explore.
 * Role-specific destinations are listed by role as a convenience; the server
 * still authorises each page.
 *
 * Accessibility follows the combobox pattern: focus stays in the input, the
 * active option is announced through `aria-activedescendant`, arrows move,
 * Enter opens, Escape closes and focus returns to whatever opened it.
 */

const MIN_QUERY = 2;
const DEBOUNCE_MS = 180;

type Group = 'Articles' | 'People' | 'Categories' | 'Actions' | 'Navigation';
const GROUP_ORDER: readonly Group[] = ['Articles', 'People', 'Categories', 'Actions', 'Navigation'];

/**
 * Typed prefixes narrow the palette, the way developer tools do:
 * `>` commands only, `@` people only, `#` categories only.
 */
type Scope = 'all' | 'commands' | 'people' | 'categories';
const SCOPES: ReadonlyArray<{ prefix: string; scope: Exclude<Scope, 'all'>; label: string }> = [
  { prefix: '>', scope: 'commands', label: 'Commands' },
  { prefix: '@', scope: 'people', label: 'People' },
  { prefix: '#', scope: 'categories', label: 'Categories' },
];

function parseQuery(query: string): { scope: Scope; term: string } {
  const match = SCOPES.find((entry) => query.startsWith(entry.prefix));
  return match
    ? { scope: match.scope, term: query.slice(1).trim() }
    : { scope: 'all', term: query.trim() };
}

interface PaletteItem {
  id: string;
  group: Group;
  label: string;
  hint?: string;
  icon?: IconName;
  avatar?: { name: string; src: string | null };
  keywords?: string;
  run: () => void;
}

type Remote =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; articles: PublicArticleSummary[]; users: UserSearchResult[] };

// Categories change rarely; one fetch per page load is plenty.
let categoryCache: Category[] | null = null;

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { status, user, signOut } = useAuth();
  const { setPreference } = useTheme();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState<Remote>({ status: 'idle' });
  const [categories, setCategories] = useState<Category[]>(categoryCache ?? []);

  const { scope, term: trimmed } = parseQuery(query);
  const scopeLabel = SCOPES.find((entry) => entry.scope === scope)?.label ?? null;
  // Remote search runs for a plain query or an `@people` one; commands and
  // categories are matched locally and never touch the network.
  const searching = trimmed.length >= MIN_QUERY && (scope === 'all' || scope === 'people');

  const go = useCallback(
    (to: string) => {
      onClose();
      void navigate(to);
    },
    [navigate, onClose],
  );

  // Focus, scroll lock and focus return.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  useEffect(() => {
    if (categoryCache) return;
    const controller = new AbortController();
    articleApi
      .fetchCategories(controller.signal)
      .then((result) => {
        categoryCache = result.categories;
        setCategories(result.categories);
      })
      .catch(() => {
        // Categories are a convenience here; search still works without them.
      });
    return () => {
      controller.abort();
    };
  }, []);

  // Debounced remote search. A query under two characters is never sent —
  // the server would refuse it (`SEARCH_QUERY_INVALID`).
  useEffect(() => {
    if (!searching) return;

    const controller = new AbortController();
    const peopleOnly = scope === 'people';
    const timer = setTimeout(() => {
      Promise.all([
        peopleOnly
          ? Promise.resolve([])
          : discoveryApi
              .fetchExplore({ q: trimmed, limit: 5 }, controller.signal)
              .then((result) => result.articles)
              .catch(() => []),
        discoveryApi
          .searchUsers(trimmed, { limit: peopleOnly ? 8 : 4 }, controller.signal)
          .then((result) => result.users)
          .catch(() => []),
      ])
        .then(([articles, users]) => {
          if (controller.signal.aborted) return;
          setRemote({ status: 'ready', articles, users });
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setRemote({ status: 'ready', articles: [], users: [] });
        });
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searching, trimmed, scope]);

  const commands = useMemo<PaletteItem[]>(() => {
    const signedIn = status === 'authenticated' && user !== null;
    const links = [
      { to: '/', label: 'Home', icon: 'home' as IconName },
      ...DISCOVER_LINKS,
      ...(signedIn ? [FEED_LINK, ...ACCOUNT_LINKS] : []),
      ...(signedIn && isReviewerRole(user.role) ? REVIEWER_LINKS : []),
      ...(signedIn && isAdminRole(user.role) ? ADMIN_LINKS : []),
    ];

    const navigation: PaletteItem[] = links.map((link) => ({
      id: `go:${link.to}`,
      group: 'Navigation',
      label: link.label,
      icon: link.icon,
      hint: link.to,
      keywords: link.to,
      run: () => {
        go(link.to);
      },
    }));

    const action = (
      id: string,
      label: string,
      icon: IconName,
      keywords: string,
      run: () => void,
      hint?: string,
    ): PaletteItem => ({
      id,
      group: 'Actions',
      label,
      icon,
      keywords,
      run,
      ...(hint ? { hint } : {}),
    });

    const actions: PaletteItem[] = signedIn
      ? [
          action('act:write', 'Write an article', 'pen', 'new draft compose editor create', () => {
            go('/write');
          }),
          action('act:saved', 'View bookmarks', 'bookmark', 'saved bookmarks reading list', () => {
            go('/saved');
          }),
          action(
            'act:profile',
            'Open my profile',
            'user',
            'profile me account portfolio',
            () => {
              go(profilePath(user.profile.username));
            },
            `@${user.profile.username}`,
          ),
          action('act:analytics', 'View my analytics', 'barChart', 'stats views readership', () => {
            go('/dashboard/analytics');
          }),
        ]
      : [
          action('act:login', 'Sign in', 'logIn', 'login account', () => {
            go('/login');
          }),
          action('act:register', 'Create an account', 'userPlus', 'register sign up join', () => {
            go('/register');
          }),
        ];

    actions.push(
      action('act:theme-light', 'Switch to light theme', 'sun', 'appearance mode', () => {
        setPreference('light');
        onClose();
      }),
      action('act:theme-dark', 'Switch to dark theme', 'moon', 'appearance mode', () => {
        setPreference('dark');
        onClose();
      }),
      action('act:theme-system', 'Use system theme', 'monitor', 'appearance mode auto', () => {
        setPreference('system');
        onClose();
      }),
    );

    if (signedIn) {
      actions.push(
        action('act:signout', 'Sign out', 'logOut', 'logout', () => {
          onClose();
          void signOut().then(() => navigate('/', { replace: true }));
        }),
      );
    }

    return [...actions, ...navigation];
  }, [status, user, go, onClose, setPreference, signOut, navigate]);

  const items = useMemo<PaletteItem[]>(() => {
    const needle = trimmed.toLowerCase();
    const matches = (text: string) => text.toLowerCase().includes(needle);

    const localCommands =
      scope === 'people' || scope === 'categories'
        ? []
        : needle === ''
          ? commands
          : commands.filter((item) => matches(item.label) || matches(item.keywords ?? ''));

    // `#` lists every category; a plain query shows the few that match.
    const categoryItems: PaletteItem[] =
      scope === 'people' || scope === 'commands' || (scope === 'all' && needle === '')
        ? []
        : categories
            .filter((category) => matches(category.name))
            .slice(0, scope === 'categories' ? 20 : 4)
            .map((category) => ({
              id: `cat:${category.id}`,
              group: 'Categories',
              label: category.name,
              icon: 'layers',
              run: () => {
                go(`/categories/${encodeURIComponent(category.slug)}`);
              },
            }));

    const remoteItems: PaletteItem[] =
      searching && remote.status === 'ready'
        ? [
            ...remote.articles.map<PaletteItem>((article) => ({
              id: `art:${article.id}`,
              group: 'Articles',
              label: article.title,
              icon: 'fileText',
              ...(article.author
                ? {
                    hint: article.category
                      ? `${article.author.fullName} · ${article.category.name}`
                      : article.author.fullName,
                  }
                : {}),
              run: () => {
                go(`/articles/${encodeURIComponent(article.slug)}`);
              },
            })),
            ...remote.users.map<PaletteItem>((person) => ({
              id: `usr:${person.id}`,
              group: 'People',
              label: person.fullName,
              hint: `@${person.username}`,
              avatar: { name: person.fullName, src: person.profilePhoto },
              run: () => {
                go(profilePath(person.username));
              },
            })),
          ]
        : [];

    const all = [...remoteItems, ...categoryItems, ...localCommands];

    if (searching && scope === 'all') {
      all.push({
        id: 'act:search-all',
        group: 'Actions',
        label: `Search all articles for “${trimmed}”`,
        icon: 'search',
        run: () => {
          go(`/explore?q=${encodeURIComponent(trimmed)}`);
        },
      });
    }

    // Stable visual grouping; the flat order is what the arrow keys walk.
    return GROUP_ORDER.flatMap((group) => all.filter((item) => item.group === group));
  }, [commands, categories, remote, searching, scope, trimmed, go]);

  const activeIndex = items.length === 0 ? -1 : Math.min(active, items.length - 1);
  const activeId = activeIndex >= 0 ? `${listId}-option-${String(activeIndex)}` : undefined;

  useEffect(() => {
    if (!activeId) return;
    document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActive((index) => (items.length === 0 ? 0 : (index + 1) % items.length));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActive((index) => (items.length === 0 ? 0 : (index - 1 + items.length) % items.length));
        break;
      case 'Home':
        event.preventDefault();
        setActive(0);
        break;
      case 'End':
        event.preventDefault();
        setActive(Math.max(0, items.length - 1));
        break;
      case 'Enter':
        event.preventDefault();
        if (activeIndex >= 0) items[activeIndex]?.run();
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        onClose();
        break;
      case 'Tab':
        // Focus stays in the field; the list is navigated with the arrows.
        event.preventDefault();
        break;
      default:
        break;
    }
  }

  const loading = searching && remote.status !== 'ready';
  // `items` is already in display order, so its index is the option index.
  const optionIndexOf = new Map(items.map((item, index) => [item.id, index]));

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-start justify-center px-3 pt-[8vh] sm:px-4 sm:pt-[12vh]">
      <div
        aria-hidden="true"
        className="animate-fade-in absolute inset-0 bg-black/40 backdrop-blur-[3px]"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search Core Coding Club"
        onKeyDown={handleKeyDown}
        className="animate-pop relative flex max-h-[min(36rem,80dvh)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-glass-line bg-elevated/95 shadow-pop backdrop-blur-xl"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Icon name="search" className="h-4.5 w-4.5 shrink-0 text-faint" />
          {scopeLabel && (
            <span className="animate-pop shrink-0 rounded-md bg-accent-soft px-1.5 py-0.5 font-mono text-[0.625rem] font-medium tracking-[0.1em] text-accent uppercase">
              {scopeLabel}
            </span>
          )}
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            aria-label="Search articles, people, categories and commands"
            placeholder="Search C3, or type > @ # to narrow…"
            value={query}
            onChange={(event) => {
              const next = event.target.value;
              setQuery(next);
              setActive(0);
              // Show the loading state from the event, not from the effect.
              const parsed = parseQuery(next);
              const remoteSearch =
                parsed.term.length >= MIN_QUERY &&
                (parsed.scope === 'all' || parsed.scope === 'people');
              setRemote(remoteSearch ? { status: 'loading' } : { status: 'idle' });
            }}
            autoComplete="off"
            spellCheck={false}
            className="h-14 min-w-0 flex-1 bg-transparent text-[0.9375rem] text-ink placeholder:text-faint focus:outline-none focus-visible:outline-none"
          />
          {loading ? (
            <Spinner className="h-4 w-4 text-faint" />
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="hidden rounded-md sm:block"
              aria-label="Close search"
            >
              <Kbd>Esc</Kbd>
            </button>
          )}
        </div>

        <div
          id={listId}
          role="listbox"
          aria-label="Results"
          className="min-h-0 flex-1 overflow-y-auto p-2"
        >
          {scope === 'all' && trimmed === '' && (
            <div className="mx-1 mt-1 mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-dashed border-line px-3 py-2 text-xs text-faint">
              <span>Narrow with</span>
              {SCOPES.map((entry) => (
                <button
                  key={entry.prefix}
                  type="button"
                  onClick={() => {
                    setQuery(entry.prefix);
                    setActive(0);
                    setRemote({ status: 'idle' });
                    inputRef.current?.focus();
                  }}
                  className="flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-0.5 transition-colors hover:bg-subtle hover:text-ink"
                >
                  <Kbd>{entry.prefix}</Kbd>
                  {entry.label.toLowerCase()}
                </button>
              ))}
            </div>
          )}

          {GROUP_ORDER.map((group) => {
            const groupItems = items.filter((item) => item.group === group);
            if (groupItems.length === 0) return null;

            return (
              <div key={group} role="group" aria-label={group} className="pb-1">
                <p
                  aria-hidden="true"
                  className="px-2.5 pt-2.5 pb-1.5 font-mono text-[0.625rem] font-medium tracking-[0.14em] text-faint uppercase"
                >
                  {group}
                </p>
                {groupItems.map((item) => {
                  const index = optionIndexOf.get(item.id) ?? 0;
                  const selected = index === activeIndex;

                  return (
                    <div
                      key={item.id}
                      id={`${listId}-option-${String(index)}`}
                      role="option"
                      aria-selected={selected}
                      onMouseMove={() => {
                        if (!selected) setActive(index);
                      }}
                      onClick={item.run}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors duration-100 pointer-coarse:py-3 ${
                        selected ? 'bg-accent-soft text-ink' : 'text-muted'
                      }`}
                    >
                      {item.avatar ? (
                        <Avatar name={item.avatar.name} src={item.avatar.src} size="xs" />
                      ) : (
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                            selected
                              ? 'border-accent/30 bg-surface text-accent'
                              : 'border-line bg-subtle text-faint'
                          }`}
                        >
                          <Icon name={item.icon ?? 'arrowRight'} className="h-3.5 w-3.5" />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate ${selected ? 'text-ink' : 'text-ink/90'}`}>
                          {item.label}
                        </span>
                        {item.hint && (
                          <span className="block truncate text-xs text-faint">{item.hint}</span>
                        )}
                      </span>
                      {selected && (
                        <Icon name="cornerDownLeft" className="h-3.5 w-3.5 shrink-0 text-faint" />
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}

          {loading && (
            <div aria-hidden="true" className="space-y-1 px-2.5 py-2">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex items-center gap-3 py-1.5">
                  <span className="skeleton h-6 w-6 rounded-md" />
                  <span
                    className="skeleton h-3.5 rounded"
                    style={{ width: `${String(62 - row * 12)}%` }}
                  />
                </div>
              ))}
            </div>
          )}

          {!loading &&
            searching &&
            remote.status === 'ready' &&
            remote.articles.length + remote.users.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-muted">
                No articles or people match “{trimmed}”.
              </p>
            )}

          {!loading && items.length === 0 && !searching && trimmed.length !== 1 && (
            <p className="px-3 py-6 text-center text-sm text-muted">
              {scope === 'people'
                ? 'Type at least two letters of a name or username.'
                : `Nothing matches “${trimmed}”.`}
            </p>
          )}

          {!searching && trimmed.length === 1 && (scope === 'all' || scope === 'people') && (
            <p className="px-3 pt-1 pb-2 text-xs text-faint">
              Keep typing — article and people search starts at 2 characters.
            </p>
          )}
        </div>

        <div className="hidden items-center gap-4 border-t border-line px-4 py-2.5 text-xs text-faint sm:flex">
          <span className="flex items-center gap-1.5">
            <Kbd>
              <Icon name="arrowUp" className="h-3 w-3" />
            </Kbd>
            <Kbd>
              <Icon name="arrowDown" className="h-3 w-3" />
            </Kbd>
            navigate
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>
              <Icon name="cornerDownLeft" className="h-3 w-3" />
            </Kbd>
            open
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>Esc</Kbd>
            close
          </span>
          <span className="ml-auto flex items-center gap-1.5 font-mono">
            <span className="h-1.5 w-1.5 rounded-full bg-positive" aria-hidden="true" />
            C3 search
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
