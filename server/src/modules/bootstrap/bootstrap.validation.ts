import { z } from 'zod';

/**
 * `POST /api/bootstrap/admin` body (docs/API.md §2.1).
 *
 * The token only. The account to promote is the signed-in caller, never a
 * value in the request, and the role is always ADMIN — neither is accepted
 * from the client.
 */
export const adminBootstrapSchema = z.strictObject({
  token: z.string().min(1, 'Enter the bootstrap token.').max(512),
});

export type AdminBootstrapInput = z.infer<typeof adminBootstrapSchema>;
