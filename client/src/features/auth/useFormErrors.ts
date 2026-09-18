import { useCallback, useState } from 'react';
import { ApiRequestError } from '../../services/apiClient';
import type { ErrorFields } from '../../types/api.types';

export interface FormErrorState {
  message: string | null;
  fields: ErrorFields;
}

const EMPTY: FormErrorState = { message: null, fields: {} };

/**
 * Maps an API failure onto form-level and field-level messages.
 *
 * Field messages come from the server's `error.fields`, so the browser shows
 * exactly the rule the server enforced rather than a duplicated client-side
 * copy of it (docs/CLAUDE.md §7).
 */
export function useFormErrors() {
  const [errors, setErrors] = useState<FormErrorState>(EMPTY);

  const clear = useCallback(() => {
    setErrors(EMPTY);
  }, []);

  const capture = useCallback((error: unknown) => {
    if (error instanceof ApiRequestError) {
      setErrors({ message: error.message, fields: error.fields ?? {} });
      return;
    }
    setErrors({ message: 'Something went wrong. Please try again.', fields: {} });
  }, []);

  return { errors, capture, clear };
}
