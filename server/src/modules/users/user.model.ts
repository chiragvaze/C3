import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  TEACHER_APPROVAL_STATUSES,
  USER_ROLES,
  type AccountStatus,
  type TeacherApprovalStatus,
  type UserRole,
} from './user.types.js';

/**
 * `users` collection (docs/DATABASE.md §2).
 *
 * Fields carrying later-phase meaning (`usernameHistory`, `followedCategories`,
 * `bio`, `socialLinks`) exist so the document shape matches the documented
 * model, but nothing in Phase 1 writes to them.
 */
const userProfileSchema = new Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 120 },

    username: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: 3,
      maxlength: 30,
    },

    // Previous usernames are preserved from Phase 2 onwards; the field exists
    // now so the document shape does not change later.
    usernameHistory: { type: [String], default: [] },

    // Populated by the Phase 3 upload flow.
    profilePhoto: { type: String, default: null },

    collegeId: { type: String, required: true, trim: true, maxlength: 60 },
    department: { type: String, required: true, trim: true, maxlength: 120 },

    // Students only; teachers have no year (docs/PRD.md §7.2). No range is
    // documented, so none is enforced beyond the type.
    year: { type: Number, default: null },

    bio: { type: String, default: null, maxlength: 500 },
    socialLinks: { type: Map, of: String, default: () => new Map<string, string>() },
  },
  { _id: false },
);

/**
 * Publishing permission (docs/SECURITY.md §6.3).
 *
 * A single, explicit capability an administrator grants to a REVIEWER: it
 * lets them publish or schedule an already-approved article. It is not a
 * role and confers nothing else — no user management, no unpublishing, no
 * admin surface. Absent on accounts created before it existed, which reads
 * as "not granted" in every query and in the default below.
 */
const publishingPermissionSchema = new Schema(
  {
    canPublish: { type: Boolean, required: true, default: false },
    grantedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    grantedAt: { type: Date, default: null },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },

    // `select: false` keeps the hash out of every query result unless a caller
    // explicitly asks for it (docs/SECURITY.md §19).
    passwordHash: { type: String, required: true, select: false },

    role: { type: String, enum: USER_ROLES, required: true },

    accountStatus: {
      type: String,
      enum: ACCOUNT_STATUSES,
      required: true,
      default: 'ACTIVE' satisfies AccountStatus,
    },

    teacherApprovalStatus: {
      type: String,
      enum: TEACHER_APPROVAL_STATUSES,
      required: true,
      default: 'NOT_APPLICABLE' satisfies TeacherApprovalStatus,
    },

    emailVerified: { type: Boolean, required: true, default: false },

    publishing: {
      type: publishingPermissionSchema,
      default: () => ({ canPublish: false, grantedBy: null, grantedAt: null }),
    },

    profile: { type: userProfileSchema, required: true },

    // Phase 9 (category following); present for shape stability only.
    followedCategories: { type: [Schema.Types.ObjectId], ref: 'Category', default: [] },

    lastLoginAt: { type: Date, default: null },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Indexes per docs/DATABASE.md §16.
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ 'profile.username': 1 }, { unique: true });
userSchema.index({ role: 1 });
userSchema.index({ accountStatus: 1 });

export type UserSchemaType = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<UserSchemaType>;

export const UserModel: Model<UserSchemaType> = model<UserSchemaType>('User', userSchema);

export type { UserRole, AccountStatus, TeacherApprovalStatus };
