import { useEffect, useState } from 'react';
import * as articleApi from '../../features/articles/article.api';
import * as categoryFollowApi from '../../features/categories/categoryFollow.api';
import type { Category } from '../../features/articles/article.types';
import { C3Mark } from '../../components/brand/Logo';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { useToast } from '../../components/ui/toast/useToast';

/**
 * "What are you interested in?" — a one-time welcome for a reader who
 * follows no categories yet.
 *
 * Choices are saved for real: each selected topic is followed through the
 * existing category-follow endpoint (docs/API.md §10), which is exactly what
 * the personal feed is built from. Nothing is stored that the server does not
 * hold. Only the "I've seen this" flag lives in this browser, so the welcome
 * does not reappear after Skip; following a topic anywhere else hides it too.
 */
interface InterestsOnboardingProps {
  userId: string;
  /** Called after topics were followed, so the page can refresh the feed. */
  onFollowed: () => void;
}

const DISMISS_KEY = (userId: string) => `c3.onboarding.interests.${userId}`;

function wasDismissed(userId: string): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY(userId)) !== null;
  } catch {
    return false;
  }
}

function rememberDismissed(userId: string): void {
  try {
    window.localStorage.setItem(DISMISS_KEY(userId), new Date().toISOString());
  } catch {
    // Not remembered: the welcome may show again, which is harmless.
  }
}

export function InterestsOnboarding({ userId, onFollowed }: InterestsOnboardingProps) {
  const toast = useToast();
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [hidden, setHidden] = useState(() => wasDismissed(userId));

  useEffect(() => {
    if (hidden) return;
    const controller = new AbortController();

    Promise.all([
      categoryFollowApi.fetchFollowedCategories(controller.signal),
      articleApi.fetchCategories(controller.signal),
    ])
      .then(([followed, all]) => {
        if (controller.signal.aborted) return;
        // Already following something: this reader has made their choices.
        if (followed.categories.length > 0) {
          setHidden(true);
          return;
        }
        setCategories(all.categories);
      })
      .catch(() => {
        // The welcome is optional; on any failure it simply does not appear.
        if (!controller.signal.aborted) setHidden(true);
      });

    return () => {
      controller.abort();
    };
  }, [hidden]);

  if (hidden || !categories || categories.length === 0) return null;

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function skip() {
    rememberDismissed(userId);
    setHidden(true);
  }

  async function save() {
    setSaving(true);
    const results = await Promise.allSettled(
      [...selected].map((id) => categoryFollowApi.followCategory(id)),
    );
    setSaving(false);

    const followed = results.filter((result) => result.status === 'fulfilled').length;
    const failed = results.length - followed;

    if (followed > 0) {
      toast.show(`Following ${String(followed)} ${followed === 1 ? 'topic' : 'topics'}`, {
        description: 'New articles in them will appear in your feed.',
      });
      rememberDismissed(userId);
      setHidden(true);
      onFollowed();
    }
    if (failed > 0) {
      toast.show(
        followed > 0 ? `${String(failed)} could not be followed` : 'Could not save your topics',
        {
          tone: 'error',
          description: 'You can follow topics any time from Categories.',
        },
      );
    }
  }

  return (
    <section
      aria-labelledby="interests-heading"
      className="gradient-border animate-rise relative overflow-hidden rounded-2xl bg-surface/80 p-5 shadow-card sm:p-7"
    >
      <C3Mark
        tone="mono"
        className="pointer-events-none absolute -right-10 -bottom-12 h-48 w-48 text-ink opacity-[0.04]"
      />
      <div className="relative space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="font-mono text-[0.6875rem] font-medium tracking-[0.14em] text-accent uppercase">
              Welcome to Core Coding Club
            </p>
            <h2
              id="interests-heading"
              className="text-xl font-semibold tracking-[-0.02em] text-ink sm:text-2xl"
            >
              What are you interested in?
            </h2>
            <p className="max-w-xl text-sm text-muted">
              Pick a few topics to follow. Your feed shows new articles from them — you can change
              this any time on Categories.
            </p>
          </div>
          <button
            type="button"
            onClick={skip}
            aria-label="Dismiss the welcome"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-faint transition-colors hover:bg-subtle hover:text-ink pointer-coarse:h-11 pointer-coarse:w-11"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        <ul className="flex flex-wrap gap-2" aria-label="Topics">
          {categories.map((category) => {
            const on = selected.has(category.id);
            return (
              <li key={category.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    toggle(category.id);
                  }}
                  className={`flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out-quint active:scale-95 pointer-coarse:h-11 ${
                    on
                      ? 'border-accent/50 bg-accent-soft text-accent'
                      : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
                  }`}
                >
                  <Icon
                    name={on ? 'check' : 'plus'}
                    className={`h-3.5 w-3.5 ${on ? 'animate-bump' : ''}`}
                  />
                  {category.name}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            disabled={selected.size === 0}
            pending={saving}
            onClick={() => void save()}
          >
            {selected.size === 0
              ? 'Choose at least one'
              : `Follow ${String(selected.size)} ${selected.size === 1 ? 'topic' : 'topics'}`}
            {!saving && selected.size > 0 && <Icon name="arrowRight" className="h-4 w-4" />}
          </Button>
          <button
            type="button"
            onClick={skip}
            className="link-underline hit-area cursor-pointer text-sm text-muted hover:text-ink"
          >
            Skip for now
          </button>
        </div>
      </div>
    </section>
  );
}
