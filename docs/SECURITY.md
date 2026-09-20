# CCC — Security Requirements

## 1. Principles
- Never trust the client.
- Authenticate private operations.
- Authorize every sensitive action.
- Validate all input.
- Minimize sensitive data.
- Never expose secrets.
- Log security-relevant actions safely.

## 2. Passwords
Use Argon2id preferred or bcrypt. Never store/log plaintext passwords.

## 3. Authentication
JWT with secure HTTP-only cookies. Production cookies should use `HttpOnly`, `Secure`, and appropriate `SameSite`. Never store JWTs in localStorage.

## 4. Email Verification / Reset
Tokens must be random, short-lived, single-use, and preferably stored hashed. Never log raw tokens.

Forgot-password responses must not reveal whether an account exists.

## 5. College Domain
Validate official college domain on the server. Frontend validation is not sufficient.

## 6. RBAC
Roles:
`STUDENT`, `TEACHER`, `REVIEWER`, `ADMIN`

Client cannot grant itself Reviewer/Admin.

## 7. Ownership
Server must check resource ownership before edit/delete actions.

## 8. Reviewer Lock
Claiming must be atomic. Admin overrides must be authorized and audited.

## 9. Rich Text / XSS
Validate TipTap node/mark types. Sanitize before rendering. Reject dangerous URLs and scripts. Do not trust raw HTML.

## 10. Image Uploads
Validate MIME, extension, file signature where practical, and size. Initial formats: JPEG, PNG, WebP. Never execute uploads. Store in isolated media storage.

## 11. Rate Limiting
Rate-limit login, registration, verification, password reset, comments, reports, views, expensive search, and sensitive Admin APIs.

## 12. CSRF
Because cookies are used, implement an appropriate CSRF/origin protection strategy using SameSite cookies plus CSRF/origin validation where required.

## 13. CORS
Allow only configured frontend origins. Do not use wildcard origins with credentialed requests.

## 14. HTTP Security
Use secure headers such as Helmet. Configure CSP, HSTS, X-Content-Type-Options, Referrer-Policy, and frame protections appropriately.

## 15. Validation
Use a schema validator such as Zod for body, params, query, editor structures, and upload metadata.

## 16. NoSQL Injection
Never pass raw user objects into MongoDB queries. Construct query objects explicitly.

## 17. Secrets
Keep database URI, JWT secrets, Cloudinary credentials, and email credentials in environment/secrets management. Never commit them.

## 18. Database
Restrict MongoDB access, use authentication/encrypted transport, least privilege, and production backups.

## 19. Privacy
Private: email, password, tokens, internal audit data. Public: approved profile fields and published articles. Public article view counts remain hidden.

## 20. Audit
Audit teacher approvals, reviewer permission changes, lock overrides, article approval/rejection/publication, moderation, account archival, and removal decisions.

Implemented in Phase 11: report resolution (`REPORT_DISMISSED`,
`REPORT_ACTION_TAKEN`), a warning issued against a comment's author
(`USER_WARNED`), and removal-request decisions (`REMOVAL_REQUEST_APPROVED`,
`REMOVAL_REQUEST_REJECTED`) — alongside the lock-override, reassignment and
publication actions Phases 5–7 already record. `GET /api/admin/audit-logs` is
the read-only viewer this requirement implies: ADMIN only, and there is no
corresponding write endpoint anywhere.

## 21. Production Checklist
- [ ] HTTPS
- [ ] Secure cookies
- [ ] CORS
- [ ] CSRF/origin protection
- [ ] Rate limiting
- [ ] Validation
- [ ] XSS sanitization
- [ ] Upload validation
- [ ] NoSQL injection protection
- [ ] Security headers
- [ ] Secrets management
- [ ] Database backups
- [ ] Audit logs
- [ ] Auth/RBAC tests
