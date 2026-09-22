import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';

/**
 * CSRF protection for state-changing requests (docs/SECURITY.md §12).
 *
 * The architecture makes origin validation the right mechanism rather than a
 * synchroniser token, and the reason is worth stating because it is the whole
 * justification for not adding one:
 *
 *  - The session cookie is `SameSite=Lax`, so a *cross-site* POST never
 *    carries it at all. That closes the classic attacker-page CSRF.
 *  - What `SameSite` does **not** close is *same-site, cross-origin*: a
 *    compromised or attacker-controlled sibling host (`evil.college.edu`
 *    against `app.college.edu`) is same-site, so the cookie *is* attached.
 *    In exactly that case the browser also sends an `Origin` header naming
 *    the sibling, which is what the check below rejects.
 *
 * A token scheme would defend the same requests and nothing more, at the cost
 * of a second credential to mint, store and rotate — so it is deliberately not
 * added (docs/SECURITY.md §22).
 *
 * `Origin` is the authority whenever it is present, because it names an exact
 * origin. `Referer` stands in when `Origin` is absent, and `Sec-Fetch-Site` —
 * which page script cannot forge, being a forbidden header name — is the last
 * resort for a browser that sent neither.
 *
 * `Sec-Fetch-Site` is deliberately *not* checked ahead of `Origin`. The client
 * and the API are different origins on the same site by design (different
 * ports in development, `app.` and `api.` in production), so every legitimate
 * request from the application carries `Sec-Fetch-Site: same-site` — the same
 * value a hostile sibling would send. Only `Origin` tells the two apart.
 */

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * `Sec-Fetch-Site` values that may proceed when nothing better is available.
 *
 * `none` means the user typed the URL or used a bookmark; `same-origin` is a
 * caller on this API's own origin. Anything else is a cross-origin request
 * that declined to say where it came from.
 */
const ALLOWED_FETCH_SITES = new Set(['same-origin', 'none']);

/**
 * Parse a header into an origin.
 *
 * Returns `undefined` when the header is absent and `null` when it is present
 * but not a URL. The distinction matters: a sandboxed iframe and some
 * cross-origin redirects send the literal string `null`, which must be
 * rejected rather than treated like a missing header.
 */
function originOf(value: string | undefined): string | null | undefined {
  if (value === undefined || value === '') return undefined;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function verifyOrigin(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const expected = new URL(env.CLIENT_URL).origin;

  // `Referer` is consulted only when `Origin` is absent entirely. A present
  // but unparseable `Origin` — the literal `null` a sandboxed iframe sends —
  // is a rejection in its own right and must not fall through to a header the
  // same page also controls.
  const declared = originOf(req.get('origin'));
  const origin = declared === undefined ? originOf(req.get('referer')) : declared;

  if (origin !== undefined) {
    if (origin === expected) next();
    else reject(req, next, `Origin: ${origin ?? 'null'}`);
    return;
  }

  /*
   * Neither header present. A browser would have sent one, so this is either a
   * non-browser client — curl, a server-to-server call — which carries no
   * ambient cookie authority and therefore no CSRF to prevent, or a browser
   * request that stripped both. `Sec-Fetch-Site` catches the second case: page
   * script cannot set it, so a cross-origin caller cannot claim same-origin.
   */
  const fetchSite = req.get('sec-fetch-site');
  if (fetchSite !== undefined && !ALLOWED_FETCH_SITES.has(fetchSite)) {
    reject(req, next, `Sec-Fetch-Site: ${fetchSite}`);
    return;
  }

  next();
}

function reject(req: Request, next: NextFunction, detail: string): void {
  // Logged without the request body, which may contain a password.
  logger.warn(`Blocked cross-origin ${req.method} ${req.path} (${detail}).`);
  next(ApiError.forbidden('Request origin is not allowed.'));
}
