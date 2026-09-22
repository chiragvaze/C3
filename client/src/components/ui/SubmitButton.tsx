import { Button } from './Button';

/**
 * The primary submit control on a form.
 *
 * A thin wrapper over `Button` so form pages keep their existing call shape
 * while the button itself stays the one in the design system.
 */
interface SubmitButtonProps {
  pending: boolean;
  children: string;
  pendingLabel: string;
}

export function SubmitButton({ pending, children, pendingLabel }: SubmitButtonProps) {
  return (
    <Button type="submit" variant="primary" size="lg" block pending={pending}>
      {pending ? pendingLabel : children}
    </Button>
  );
}
