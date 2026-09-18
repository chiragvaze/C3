import type { SessionKind } from '../../utils/jwt.js';
import type { SelfUserDto } from '../users/user.types.js';

export interface RegistrationResult {
  user: SelfUserDto;
  /** True when the account still needs Admin approval after verification. */
  requiresAdminApproval: boolean;
}

export interface VerificationResult {
  /** True when the user may now log in. */
  canLogIn: boolean;
  requiresAdminApproval: boolean;
}

export interface LoginResult {
  user: SelfUserDto;
  token: string;
  sessionKind: SessionKind;
}
