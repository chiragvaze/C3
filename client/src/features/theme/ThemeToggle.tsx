import { useTheme } from './useTheme';
import { Icon } from '../../components/ui/Icon';
import { buttonClass } from '../../components/ui/buttonStyles';

/**
 * Cycles light → dark → system.
 *
 * A three-state cycle rather than a switch, because "follow my system" is a
 * real choice and hiding it would make the toggle lie about what is happening.
 */
const NEXT = { light: 'dark', dark: 'system', system: 'light' } as const;
const LABEL = {
  light: 'Light theme',
  dark: 'Dark theme',
  system: 'System theme',
} as const;

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { preference, resolved, setPreference } = useTheme();

  return (
    <button
      type="button"
      onClick={() => {
        setPreference(NEXT[preference]);
      }}
      title={`${LABEL[preference]} — switch to ${LABEL[NEXT[preference]].toLowerCase()}`}
      aria-label={`${LABEL[preference]}. Switch to ${LABEL[NEXT[preference]].toLowerCase()}`}
      className={buttonClass({
        variant: 'ghost',
        size: 'md',
        iconOnly: true,
        className: `relative ${className}`,
      })}
    >
      <Icon name={resolved === 'dark' ? 'moon' : 'sun'} className="h-4.5 w-4.5" />
      {/* A dot marks "following the system" so the icon alone is not ambiguous. */}
      {preference === 'system' && (
        <span
          aria-hidden="true"
          className="absolute right-1.5 bottom-1.5 h-1.5 w-1.5 rounded-full bg-accent"
        />
      )}
    </button>
  );
}
