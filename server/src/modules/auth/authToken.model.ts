import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';

/**
 * `auth_tokens` collection (docs/DATABASE.md §15).
 *
 * Only the SHA-256 digest of a token is stored, so a database dump yields no
 * usable verification or reset links. `usedAt` enforces single use
 * (docs/SECURITY.md §4).
 *
 * `REFRESH_SESSION` is part of the documented enum but unused: "Remember Me"
 * is implemented as a longer cookie lifetime, with no refresh rotation.
 */
export const AUTH_TOKEN_TYPES = [
  'EMAIL_VERIFICATION',
  'PASSWORD_RESET',
  'REFRESH_SESSION',
] as const;
export type AuthTokenType = (typeof AUTH_TOKEN_TYPES)[number];

const authTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: AUTH_TOKEN_TYPES, required: true },

    // SHA-256 hex digest of the raw token. The raw token is never persisted.
    tokenHash: { type: String, required: true },

    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

authTokenSchema.index({ tokenHash: 1, type: 1 });
authTokenSchema.index({ userId: 1, type: 1 });

// Let MongoDB reap expired tokens rather than accumulating them forever.
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type AuthTokenSchemaType = InferSchemaType<typeof authTokenSchema>;
export type AuthTokenDocument = HydratedDocument<AuthTokenSchemaType>;

export const AuthTokenModel: Model<AuthTokenSchemaType> = model<AuthTokenSchemaType>(
  'AuthToken',
  authTokenSchema,
  'auth_tokens',
);
