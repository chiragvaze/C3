export type UserRole = 'STUDENT' | 'TEACHER' | 'REVIEWER' | 'ADMIN';
export type AccountStatus = 'ACTIVE' | 'ARCHIVED';
export type TeacherApprovalStatus = 'NOT_APPLICABLE' | 'PENDING' | 'APPROVED' | 'REJECTED';

/** The authenticated user's own account, as returned by `GET /api/auth/me`. */
export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  accountStatus: AccountStatus;
  teacherApprovalStatus: TeacherApprovalStatus;
  emailVerified: boolean;
  /**
   * Capabilities resolved by the server. For deciding what to show only — the
   * server authorises every action again (docs/SECURITY.md §1, §6.3).
   *
   * Optional because an API older than this client omits it (e.g. while a
   * deployment is in progress); absent means "no extra capabilities".
   */
  permissions?: {
    /** ADMIN, or a REVIEWER an administrator granted publishing permission. */
    canPublish: boolean;
  };
  profile: {
    fullName: string;
    username: string;
    profilePhoto: string | null;
    collegeId: string;
    department: string;
    year: number | null;
    bio: string | null;
    socialLinks: Record<string, string>;
  };
  createdAt: string;
}

interface BaseRegistration {
  email: string;
  password: string;
  fullName: string;
  username: string;
  collegeId: string;
  department: string;
}

export interface StudentRegistration extends BaseRegistration {
  role: 'STUDENT';
  year: number;
}

export interface TeacherRegistration extends BaseRegistration {
  role: 'TEACHER';
}

export type RegistrationPayload = StudentRegistration | TeacherRegistration;

export interface RegistrationResponse {
  user: AuthUser;
  requiresAdminApproval: boolean;
  message: string;
}

export interface VerificationResponse {
  canLogIn: boolean;
  requiresAdminApproval: boolean;
  message: string;
}

export interface MessageResponse {
  message: string;
}
