# Core Coding Club (C3) — User Flows

## 1. Public Reader
```text
Landing → Explore → Published Article → Read / Share / Author Profile
```
Login is required for likes, comments, reposts, saves and publishing.

## 2. Student Registration
```text
Register → Student → Details → College Email Verification → ACTIVE → Login
```

## 3. Teacher Registration
```text
Register → Teacher → Details → Email Verification
→ PENDING ADMIN APPROVAL
→ Approve → ACTIVE
or Reject → REJECTED
```

## 4. Login
```text
Email + Password → Authenticate → Secure Session → Home/Dashboard
```

## 5. Password Reset
```text
Forgot Password → College Email → Secure Reset Link → New Password → Login
```

## 6. Create Article
```text
Write → Title → Content → Images → Category → Tags → Autosave → Draft
```

## 7. Submit
```text
Draft → Preview → Submit → SUBMITTED → Reviewer Queue
```

## 8. Reviewer Claim
```text
Available Articles → Claim → Atomic Lock → UNDER_REVIEW
```

## 9. Request Changes
```text
Review → Highlight Text → Inline Comments → Overall Feedback
→ CHANGES_REQUESTED → Author edits → New Version → RESUBMITTED
```

## 10. Reject
```text
UNDER_REVIEW → Reason → REJECTED
```

## 11. Approve
```text
UNDER_REVIEW → APPROVE → APPROVED
```

## 12. Publish
```text
APPROVED → Publish Now → PUBLISHED
```
or:
```text
APPROVED → Schedule → SCHEDULED → Scheduler → PUBLISHED
```
Performed by an Admin, or by a Reviewer an Admin has granted publishing
permission (never on their own article; `SECURITY.md` §6.3).

When that permission ends (revoked, reviewer role revoked, account archived):
```text
SCHEDULED (set by that reviewer) → withdrawn → APPROVED → Admin may schedule again
```
The scheduler applies the same rule at publication time: a reviewer's
schedule whose creator is no longer authorized returns to `APPROVED` instead
of publishing. Admin schedules are unaffected.

## 13. Featured
```text
Approved → Reviewer Nomination → Admin Approval → Featured
```

## 14. Trending
```text
Published → Recent Engagement + Recency → Trending Score → Trending
```

## 15. Like/Unlike
```text
Article → Like → Unique interaction
Like again → Remove interaction
```

## 16. Comments
```text
Article → Comment → Comment
Comment → Reply → parentCommentId
```

## 17. Repost
```text
Article → Repost → Reference original article → Appears in user's profile/feed
```

## 18. Bookmark
```text
Article → Save → Saved Articles
```

## 19. Category Following
```text
Category → Follow → Personalized feed signal
```

## 20. Report
```text
Article/Comment → Report → Select reason → Admin Queue
```

Comment actions: dismiss, delete, warn user.

## 21. Removal Request
```text
Published Article → Request Removal → Admin → Approve/Reject
```

## 22. Account Deletion
```text
Settings → Request Deletion → Admin → Archive Account
→ Published articles preserved → Former Member profile
```

## 23. Username Change
```text
Profile Settings → New Username → Availability → Confirm
→ New canonical URL + old URL redirect
```

## 24. Reviewer Timeout
```text
Claim → Lock expires → Release → Available again
```

## 25. Invariants
1. Public users see published content only.
2. Only one reviewer owns an active review lock.
3. Authors cannot approve their own articles.
4. Client roles are never trusted.
5. Only Admin can approve teachers.
6. Only approved articles can be scheduled/published.
7. Published attribution is preserved.
