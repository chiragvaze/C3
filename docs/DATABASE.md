# CCC — MongoDB Database Design

## 1. Principles
- MongoDB + Mongoose.
- Use ObjectId references for major relationships.
- Do not embed unbounded comments/likes inside articles.
- Preserve article versions as immutable records.
- Enforce uniqueness with indexes.
- Use soft deletion/archive where publication history matters.

## 2. users
```text
_id
email
passwordHash
role
accountStatus
teacherApprovalStatus
emailVerified
profile:
  fullName
  username
  usernameHistory[]
  profilePhoto
  collegeId
  department
  year
  bio
  socialLinks
followedCategories[]
lastLoginAt
createdAt
updatedAt
archivedAt
```
Email and current username are unique. Email is private. Password hash is never returned.

## 3. articles
```text
_id
authorId
title
slug
currentVersionId
categoryId
tagIds[]
status
review:
  reviewerId
  claimedAt
  lockExpiresAt
  lastReviewId
publication:
  scheduledAt
  publishedAt
  unpublishedAt
featured:
  isFeatured
  featuredAt
  featuredBy
engagement:
  likeCount
  commentCount
  repostCount
  shareCount
viewStats:
  totalViews
removal:
  removalRequested
  removalRequestId
createdAt
updatedAt
```

Statuses:
`DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `CHANGES_REQUESTED`, `RESUBMITTED`, `REJECTED`, `APPROVED`, `SCHEDULED`, `PUBLISHED`, `UNPUBLISHED`

## 4. article_versions
```text
_id
articleId
versionNumber
title
content
categoryId
tagIds[]
createdBy
createdAt
```
Store TipTap JSON. Versions are immutable. Unique `(articleId, versionNumber)`.

## 5. reviews
```text
_id
articleId
articleVersionId
reviewerId
decision
overallFeedback
inlineComments[]
createdAt
updatedAt
```
Inline comment fields:
`from`, `to`, `selectedText`, `comment`, `errorType`.

Error types:
`GRAMMAR`, `FACTUAL`, `FORMATTING`, `CONTENT`, `CLARITY`, `OTHER`

Decisions:
`REQUEST_CHANGES`, `REJECT`, `APPROVE`

## 6. comments
```text
_id
articleId
authorId
parentCommentId
content
edited
editedAt
likeCount
deleted
deletedAt
createdAt
updatedAt
```
Use `parentCommentId` for replies.

## 7. Interaction collections
`article_likes`: `articleId`, `userId`, `createdAt` — unique `(articleId,userId)`

`comment_likes`: `commentId`, `userId`, `createdAt` — unique `(commentId,userId)`

`reposts`: `articleId`, `userId`, `createdAt` — unique `(articleId,userId)`

`bookmarks`: `articleId`, `userId`, `createdAt` — unique `(articleId,userId)`

## 8. categories
```text
_id
name
slug
description
displayOrder
isActive
createdAt
updatedAt
```
Unique name and slug.

## 9. tags
```text
_id
name
normalizedName
slug
usageCount
createdBy
createdAt
updatedAt
```
Normalize case/whitespace to reduce duplicates.

## 10. category_follows
```text
_id
userId
categoryId
createdAt
```
Unique `(userId,categoryId)`.

## 11. reports
```text
_id
reporterId
targetType
targetId
reason
status
adminAction
resolvedBy
resolvedAt
createdAt
updatedAt
```
Target types: `ARTICLE`, `COMMENT`

Reasons: `SPAM`, `INAPPROPRIATE`, `COPYRIGHT`, `FALSE_INFORMATION`, `OTHER`

Statuses: `OPEN`, `DISMISSED`, `ACTION_TAKEN`

## 12. removal_requests
```text
_id
articleId
requesterId
reason
status
adminId
adminComment
createdAt
updatedAt
resolvedAt
```
Statuses: `PENDING`, `APPROVED`, `REJECTED`

## 13. article_view_events
```text
_id
articleId
viewerUserId
anonymousVisitorKey
sessionKey
timestamp
```
Use aggregation/retention strategy so raw events do not grow without bound.

## 14. audit_logs
```text
_id
actorId
action
targetType
targetId
metadata
createdAt
```
Never store secrets.

## 15. auth_tokens
Optional persistent-token collection:
```text
_id
userId
type
tokenHash
expiresAt
usedAt
createdAt
```
Types: `EMAIL_VERIFICATION`, `PASSWORD_RESET`, `REFRESH_SESSION`

## 16. Key indexes
```text
users: unique email, unique username, role, accountStatus
articles: unique slug, authorId+status, status+createdAt,
          status+publication.scheduledAt, categoryId+status+createdAt,
          review.reviewerId+status
article_versions: articleId+versionNumber unique
reviews: articleId+createdAt, reviewerId+createdAt
comments: articleId+createdAt, articleId+parentCommentId+createdAt
interactions: relevant user/content unique pairs
reports: status+createdAt
```

## 17. Data Rules
- Public articles remain attributable to their author.
- Archived users preserve published articles.
- Comments can be soft-deleted.
- Public APIs must use explicit DTOs.
- Never expose password hashes, tokens, or private email.
