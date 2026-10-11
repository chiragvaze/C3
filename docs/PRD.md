# Core Coding Club (C3) --- Product Requirements Document

**Document Type:** Product Requirements Document (PRD)\
**Project:** Core Coding Club (C3) College Publication Platform\
**Version:** 1.0 (MVP)\
**Status:** Requirements Baseline\
**Date:** 2026-09-18

------------------------------------------------------------------------

## 1. Product Overview

Core Coding Club (C3) is a college-wide digital publication
platform where students and teachers can write, submit, review, publish,
discover, and interact with articles.

The platform combines the editorial workflow of a college publication
with modern social reading features. Anyone can publicly read published
articles, while authenticated college users can interact with content
and contribute articles.

The platform is designed around a controlled publication lifecycle:

**Draft → Submitted → Under Review → Changes Requested / Rejected /
Approved → Scheduled → Published**

A key differentiator is the reviewer workflow: authorized reviewers can
claim an available article, after which the article is locked to that
reviewer. Reviewers can provide both inline feedback and overall
feedback, and authors can revise and resubmit using article versioning.

------------------------------------------------------------------------

## 2. Product Vision

Create a professional, centralized digital publication platform for the
college community where:

-   Students and teachers can share ideas and knowledge.
-   Articles go through a structured quality-review process.
-   Readers can discover and interact with published content.
-   The club can maintain editorial control and a long-term
    publication archive.
-   The system remains modular enough to add advanced features later.

------------------------------------------------------------------------

## 3. Goals

### 3.1 Primary Goals

1.  Provide a professional platform for college article publishing.
2.  Allow students and teachers to create and submit rich articles.
3.  Establish a controlled reviewer-based editorial workflow.
4.  Allow reviewers to provide precise, actionable feedback.
5.  Support article revisions and version history.
6.  Allow approved articles to be published immediately or scheduled.
7.  Provide public access to published articles.
8.  Provide modern social interactions such as likes, comments, reposts,
    saves, and sharing.
9.  Give authors private article-view analytics.
10. Give Admins sufficient controls to manage users, reviewers,
    articles, reports, and publication.
11. Implement strong authentication, authorization, validation, and
    upload security.
12. Keep the architecture extensible for future features.

### 3.2 Secondary Goals

-   Encourage student participation.
-   Build a searchable college publication archive.
-   Highlight high-quality and popular articles.
-   Support both student and faculty authors.
-   Provide a polished, mobile-first responsive user experience that is
    progressively enhanced for tablet and desktop.

------------------------------------------------------------------------

## 4. Non-Goals for MVP

The following are intentionally excluded from the first version:

-   Followers/following between users.
-   Direct messaging/chat.
-   Push notifications.
-   Email notifications other than authentication-related emails.
-   Native mobile apps (the web app itself is mobile-first and responsive —
    see §34).
-   Video uploads.
-   PDF/DOCX article attachments.
-   Article galleries.
-   Anonymous publishing.
-   Advanced bookmark folders/collections.
-   Full account suspension/ban automation.
-   Complex AI recommendation engine.
-   Advanced reading-history UI.
-   Public article view counts.
-   Public author email addresses.

These can be considered in future releases.

------------------------------------------------------------------------

## 5. Target Users

### 5.1 Student

A college student who wants to read, interact with, and publish
articles.

### 5.2 Teacher

A college faculty member who can read, interact with, and publish
articles after their account has been approved by Admin.

### 5.3 Reviewer

An authorized person responsible for reviewing submitted articles and
providing editorial feedback.

### 5.4 Admin

The platform/club administrator responsible for user management,
reviewer authorization, moderation, publication management, and system
configuration.

### 5.5 Public Reader

Anyone who visits the website. A public reader can browse and read
published articles without an account.

------------------------------------------------------------------------

## 6. Roles and Permissions

### 6.1 Student

Students can:

-   Register using an official college email.
-   Verify their email.
-   Log in and log out.
-   Reset their password.
-   Create and edit drafts.
-   Submit articles for review.
-   Withdraw submissions where permitted.
-   Receive reviewer feedback through the article review system.
-   Revise and resubmit articles.
-   View article version history relevant to their work.
-   View status of their articles.
-   View analytics for their own published articles.
-   Like articles.
-   Comment and reply.
-   Edit/delete their own comments.
-   Report articles/comments.
-   Repost articles.
-   Share articles.
-   Save/unsave articles.
-   Follow categories.
-   Search articles and users.
-   Maintain a public profile.
-   Request account deletion.

### 6.2 Teacher

Teachers have the same content and interaction capabilities as students
after Admin approval.

Teacher registration differs because:

**Teacher → email verification → Pending Admin Approval →
Approved/Rejected**

### 6.3 Reviewer

A Reviewer can:

-   View articles waiting for review.
-   Claim an available article.
-   Review a claimed article.
-   Add inline comments to specific article text.
-   Add overall review feedback.
-   Mark error types such as grammar, factual, formatting, or content
    issues.
-   Request changes.
-   Reject an article.
-   Approve an article.
-   View review history.
-   Review article versions.
-   Nominate approved articles for Featured status.
-   See review deadlines.
-   Lose/finish article locks according to the configured review
    timeout.
-   Publish, schedule or cancel the schedule of approved articles — only
    when an Admin has explicitly granted that reviewer publishing
    permission, never for an article the reviewer wrote, and never
    unpublish.

A Reviewer cannot automatically access every Admin capability.
Publishing permission is a single capability, not an Admin role
(`SECURITY.md` §6.3).

### 6.4 Admin

Admin can:

-   Manage users.
-   Approve/reject teacher registrations.
-   Grant/revoke Reviewer permissions.
-   Manage reviewers.
-   View and manage articles.
-   Manage categories and tags.
-   Override reviewer article locks.
-   Reassign articles.
-   Manage publishing schedules.
-   Feature approved articles.
-   Review reports.
-   Moderate comments.
-   Manage removal requests.
-   View platform analytics.
-   Manage configurable platform settings.
-   Unpublish/remove published articles where permitted.

------------------------------------------------------------------------

## 7. Authentication and Registration

### 7.1 College Email Restriction

Only official college email domains are allowed.

Non-college addresses such as Gmail/Yahoo/etc. must be rejected during
registration.

The exact official college email domain(s) will be configured before
production deployment.

### 7.2 Registration Fields

#### Student

-   Full name
-   College email
-   Password
-   College/Student ID
-   Department
-   Year
-   Suggested username
-   Optional profile photo

#### Teacher

-   Full name
-   College email
-   Password
-   Faculty/Employee ID
-   Department
-   Suggested username
-   Optional profile photo

### 7.3 Username

The system should:

-   Suggest a username based on the user's name.
-   Allow the user to edit the suggestion.
-   Enforce uniqueness.
-   Enforce safe username formatting.
-   Prevent inappropriate/reserved usernames.
-   Allow username changes later.
-   Preserve previous usernames internally.
-   Redirect old profile URLs to the current profile URL.

Example:

`/u/prince.suthar` → `/u/prince.codes`

### 7.4 Student Registration Flow

1.  User opens Register.
2.  Selects Student.
3.  Enters required information.
4.  System validates college email.
5.  System sends email verification.
6.  User verifies email.
7.  Student account becomes active.
8.  Student can log in.

### 7.5 Teacher Registration Flow

1.  User opens Register.
2.  Selects Teacher.
3.  Enters required information.
4.  System validates college email.
5.  System sends email verification.
6.  User verifies email.
7.  Account enters Pending Admin Approval.
8.  Admin reviews the teacher registration.
9.  Admin approves or rejects the account.
10. Approved teacher can log in.

Users must not be able to freely switch their role after registration.

### 7.6 Login

Login requires:

-   College email
-   Password
-   Remember Me option

### 7.7 Password Reset

Flow:

**Forgot Password → College Email → Secure Reset Link/Verification → New
Password → Login**

### 7.8 Security Requirements

-   Passwords must be securely hashed.
-   Authentication tokens must use secure mechanisms.
-   Prefer JWT authentication with secure HTTP-only cookies.
-   Use appropriate cookie flags such as `HttpOnly`, `Secure` in
    production, and `SameSite`.
-   Implement role-based authorization on the backend.
-   Rate-limit authentication and sensitive API endpoints.
-   Validate and sanitize user input.
-   Protect against common web attacks.
-   Secure image upload handling.
-   Protect reviewer locks against unauthorized changes.
-   Record important Admin/Reviewer actions in audit logs.

------------------------------------------------------------------------

## 8. Public Access

The platform should be publicly readable.

### Public users can:

-   Visit the landing page.
-   Browse published articles.
-   Read full published articles.
-   Search/explore published content.
-   View public author profiles.
-   View published articles by an author.
-   Share article links.

### Login is required for:

-   Like
-   Comment
-   Reply
-   Repost
-   Save
-   Submit articles
-   Access dashboards
-   Reviewer functions
-   Admin functions
-   Personalized feed behavior

------------------------------------------------------------------------

## 9. Landing Page

The public landing page should communicate the platform's purpose and
provide easy access to content.

Suggested sections:

1.  C3 branding.
2.  College affiliation/subtle college branding.
3.  Login/Register actions.
4.  Featured articles.
5.  Latest articles.
6.  Trending content.
7.  Categories.
8.  About C3.
9.  How the publication process works.
10. Footer with appropriate college/club information and links to the
    policy pages.

### 9.1 Policy pages

Public, no sign-in required, linked from the footer and from registration:
Privacy Policy (`/privacy-policy`), Terms of Service (`/terms-of-service`),
Community Guidelines (`/community-guidelines`), Content and Publishing
Policy (`/content-policy`), Copyright Policy (`/copyright-policy`), Cookie
Policy (`/cookie-policy`) and Contact / Report an Issue (`/contact`), plus an
index at `/policies`. They describe what the platform actually does. They are
drafts that require legal review before adoption: the organisation's legal
name, jurisdiction, contacts, providers, effective date and retention
decisions appear as visible `[…]` placeholders until confirmed
(`client/src/pages/policies/policyFacts.ts`).

------------------------------------------------------------------------

## 10. Homepage / Feed

The homepage uses a hybrid editorial + social design.

### Sections

-   Featured
-   Trending
-   Latest Articles
-   Categories
-   Personalized content where applicable
-   Search/Explore entry point

### Article Card

An article card may display:

-   Author profile photo
-   Author name
-   Username
-   Category
-   Tags
-   Publication date
-   Article title
-   Article excerpt/preview
-   Preview image derived from article content where appropriate
-   Like count
-   Comment count
-   Repost count
-   Share action
-   Save action

Public view counts must not be displayed.

------------------------------------------------------------------------

## 11. Explore and Search

Explore should support:

-   Latest
-   Trending
-   Featured
-   Categories
-   Search
-   Filters
-   Sorting

### Search targets

-   Article title
-   Author name
-   Username
-   Tags
-   Categories

### Sorting

-   Latest
-   Popular
-   Most Discussed

### User Search

Users can search public users by:

-   Name
-   Username

College email must not be publicly searchable.

------------------------------------------------------------------------

## 12. Categories

Initial categories include:

-   Technology
-   AI & Machine Learning
-   Cybersecurity
-   Education
-   Campus Life
-   College News
-   Innovation
-   Career
-   Science
-   Arts & Culture
-   Gaming
-   Environment
-   Opinion
-   Photography
-   Others

Admin should be able to add, remove, rename, and reorder categories.

------------------------------------------------------------------------

## 13. Tags

Articles support tags.

Authors can:

-   Select existing tags.
-   Create new tags.

The backend should normalize/validate tags to reduce duplicates such as:

-   `AI`
-   `ai`
-   `Artificial Intelligence`

Admin should be able to manage tags later.

------------------------------------------------------------------------

## 14. Personalized Feed

Users can follow categories.

The system may personalize content using:

-   Followed categories
-   Likes
-   Saves
-   Reposts
-   General interaction signals
-   Trending content
-   Recent published content

The first recommendation implementation should be rule-based/simple
rather than a complex machine-learning recommendation engine.

A visible reading-history feature is not included in MVP.

------------------------------------------------------------------------

## 15. Article Creation

### 15.1 Article Editor

Use a Notion/Medium-style block editor.

Expected capabilities:

-   Paragraph blocks
-   Headings
-   Bold
-   Italic
-   Lists
-   Numbered lists
-   Quotes
-   Links
-   Images
-   Image captions where supported
-   Code blocks
-   Slash commands
-   Drag/reorder blocks
-   Preview
-   Autosave
-   Manual Save Draft

### 15.2 Article Fields

-   Title
-   Body/content
-   Category
-   Tags
-   Embedded images
-   Author
-   Status
-   Version
-   Created timestamp
-   Updated timestamp
-   Publication timestamp when published
-   Review information
-   Engagement data

No dedicated cover image is required.

The system may derive an article preview/thumbnail from the first
suitable image later.

### 15.3 Media

MVP supports images only.

Supported formats should include common web-safe formats such as:

-   JPG/JPEG
-   PNG
-   WebP

The system must enforce:

-   File-size limits
-   MIME/type validation
-   File extension validation
-   Safe upload processing
-   Storage outside MongoDB

Cloud image storage is planned.

------------------------------------------------------------------------

## 16. Drafts and Autosave

Authors can:

-   Save manually.
-   Have drafts autosaved periodically.
-   Resume unfinished drafts later.

Editor should communicate save status, e.g.:

`Saving...`

`Saved`

`Saved 10 seconds ago`

------------------------------------------------------------------------

## 17. Article Lifecycle

Primary lifecycle:

``` text
DRAFT
  ↓
SUBMITTED
  ↓
UNDER REVIEW
  ├── REQUEST CHANGES
  │       ↓
  │   STUDENT EDITS
  │       ↓
  │   RESUBMITTED
  │       ↓
  │   UNDER REVIEW
  │
  ├── REJECTED
  │
  └── APPROVED
          ↓
      SCHEDULED
          ↓
      PUBLISHED
```

### Possible statuses

-   Draft
-   Submitted
-   Under Review
-   Changes Requested
-   Resubmitted
-   Rejected
-   Approved
-   Scheduled
-   Published
-   Unpublished/Archived as required

------------------------------------------------------------------------

## 18. Article Versioning

Every meaningful revision should be represented as a version.

Example:

``` text
Version 1
↓
Submitted
↓
Reviewer feedback
↓
Version 2
↓
Author changes content
↓
Resubmitted
↓
Version 3
↓
Approved
```

Requirements:

-   Preserve previous versions.
-   Identify current version.
-   Associate reviews with versions.
-   Allow reviewer comparison between versions.
-   Publish only the approved version.
-   Prevent accidental loss of previous article content.

------------------------------------------------------------------------

## 19. Reviewer Claim/Lock System

### 19.1 Available Articles

Reviewers see a queue of articles awaiting review.

Each item can show:

-   Title
-   Author
-   Category
-   Submission time
-   Current status
-   Claim/Review action

### 19.2 Claiming

When a Reviewer claims an article:

-   The system atomically assigns the article to that reviewer.
-   Other reviewers cannot claim/review it.
-   The article displays its review lock state.
-   The reviewer becomes responsible for completing the review.

This must be concurrency-safe so two reviewers cannot claim the same
article.

### 19.3 Review Timeout

The review lock has a configurable expiration period.

If the reviewer does not complete the review:

-   The lock automatically expires.
-   The article becomes available to reviewers again.

Admin can override the lock and reassign/release the article at any
time.

------------------------------------------------------------------------

## 20. Review System

Reviewer actions:

### Request Changes

Reviewer can:

-   Highlight exact article text.
-   Attach an inline comment.
-   Select an error type.
-   Add overall feedback.

Suggested error types:

-   Grammar
-   Factual
-   Formatting
-   Content
-   Clarity
-   Other

### Reject

Reviewer can permanently reject an article and must provide a reason.

### Approve

Reviewer approves the article for publication.

Approval does not necessarily mean immediate publication because the
Admin/publishing workflow supports scheduling.

### Review History

The system should preserve:

-   Reviewer
-   Review date
-   Article version
-   Inline comments
-   Overall feedback
-   Decision
-   Status changes

------------------------------------------------------------------------

## 21. Featured Articles

Featured is different from Trending.

### Trending

Automatically calculated using recent engagement and recency.

Potential signals:

-   Views
-   Likes
-   Comments
-   Reposts
-   Shares
-   Recency

The exact scoring formula can be tuned after launch.

### Featured

A deliberate editorial selection.

Workflow:

**Approved article → Reviewer nomination → Admin final approval**

Admin can also directly feature an approved article.

------------------------------------------------------------------------

## 22. Publishing and Scheduling

After approval, an Admin — or a Reviewer an Admin has granted
publishing permission (§6.3) — can:

-   Publish immediately.
-   Schedule for a future date/time.
-   Reschedule.
-   Cancel scheduled publication.

Admins grant and revoke a reviewer's publishing permission from User
management ("Reviewer Permissions"). Unpublishing remains Admin-only.

The system must prevent an article from becoming public before its
scheduled time.

Only approved content may enter the scheduled/published state.

------------------------------------------------------------------------

## 23. Article Interaction

### 23.1 Likes

-   One like per authenticated user per article.
-   Clicking again removes the like.
-   Prevent duplicate likes at database level.

### 23.2 Reposts

A user can repost an article.

A repost:

-   Appears in the user's profile/feed.
-   Increases repost count.
-   References the original article instead of duplicating article
    content.
-   Preserves original author attribution.

### 23.3 Sharing

Share action should support:

-   Copy link
-   WhatsApp
-   Instagram where supported by platform sharing behavior
-   X
-   Facebook
-   LinkedIn
-   Email
-   Native device/browser sharing when supported

Every published article should have a stable shareable URL.

------------------------------------------------------------------------

## 24. Bookmarks

MVP uses simple save/unsave.

Users can:

-   Save a published article.
-   Unsave it.
-   View their Saved Articles page.

Folders/collections are not included in MVP.

------------------------------------------------------------------------

## 25. Comments and Discussions

Users can:

-   Add comments.
-   Reply to comments.
-   Like comments.
-   Edit their own comments.
-   Delete their own comments.
-   Mention users using `@username`.
-   Report comments.

Edited comments should show an **Edited** indicator.

### Moderation

Admin can:

-   Dismiss a report.
-   Delete a reported comment.
-   Warn the user.

Advanced account bans/suspensions are deferred.

------------------------------------------------------------------------

## 26. Article Reporting

Users can report published articles.

Initial report reasons:

-   Spam
-   Inappropriate content
-   Copyright/Plagiarism
-   False or misleading information
-   Other

Admin receives the report and can review it.

------------------------------------------------------------------------

## 27. Article Removal

### Draft

Author can freely edit/delete drafts.

### Submitted/Under Review

Author may withdraw the submission where allowed.

### Published

Author cannot directly delete a published article.

Author can submit:

**Request Removal**

The request goes to Admin for review.

Admin decides whether to remove/unpublish the article.

------------------------------------------------------------------------

## 28. Article Views and Analytics

Views must be tracked internally.

### Public

View count is not displayed.

### Article Owner

The owner can see:

-   Total views
-   Other future analytics as the system evolves

### Admin

Admin can access platform-level analytics.

The system should use reasonable view-deduplication/anti-inflation logic
rather than counting every browser refresh blindly.

------------------------------------------------------------------------

## 29. Public Profiles

Every user has a public profile URL:

`/u/{username}`

Example:

`/u/chirag.vaze`

### Public profile fields

-   Profile photo
-   Full name
-   Username
-   College ID where intentionally designated public
-   Department
-   Year
-   Bio
-   Social links
-   Published articles

Sensitive authentication information, including password and college
email, must remain private.

### Archived Profiles

If a user account is deleted after an approved deletion request:

-   Published articles remain.
-   Author attribution remains.
-   Profile becomes archived.
-   Profile can indicate **Former Member**.
-   User cannot log in unless restored by Admin.
-   Published content remains part of the college archive.

------------------------------------------------------------------------

## 30. Username Changes

Usernames must be:

-   Unique.
-   Validated.
-   Changeable later.

When changed:

-   New profile URL becomes canonical.
-   Old profile URL redirects to the new URL.
-   Previous username is stored internally.
-   Old links should continue working.

------------------------------------------------------------------------

## 31. Account Deletion

Users can request account deletion.

Flow:

**Settings → Account → Request Account Deletion**

Admin reviews/processes the request.

Published articles remain preserved under an archived profile as
described above.

------------------------------------------------------------------------

## 32. Dashboards

### 32.1 Student/Teacher Dashboard

Initial navigation:

-   My Articles
    -   Drafts
    -   Under Review
    -   Changes Requested
    -   Approved
    -   Published
    -   Rejected
-   Create Article
-   Saved Articles
-   Review History
-   My Article Analytics
-   Profile Settings

### 32.2 Reviewer Dashboard

-   Available Articles
-   My Reviews
-   Currently Reviewing
-   Changes Requested
-   Approved
-   Rejected
-   Completed Reviews
-   Review History
-   Review Deadlines
-   Featured Nominations

### 32.3 Admin Dashboard

#### Overview

-   Total users
-   Students
-   Teachers
-   Active reviewers
-   Total articles
-   Pending reviews
-   Published articles
-   Rejected articles
-   Reported comments

#### Users

-   Search users
-   View profiles
-   Approve/reject teachers
-   Assign/revoke reviewer permissions
-   Manage user status

#### Articles

-   View articles
-   Manage statuses
-   Manage categories
-   Manage tags
-   Manage publication schedules
-   Unpublish/remove where permitted
-   Feature articles

#### Reviews

-   View claimed articles
-   See reviewer assignments
-   Override locks
-   Reassign reviews

#### Reports

-   Article reports
-   Comment reports
-   Review and take action

#### Analytics

-   Platform activity
-   Article engagement
-   Views
-   Publication statistics

#### Settings

-   Categories
-   Tags
-   Review timeout
-   Publishing settings
-   Other configurable settings

------------------------------------------------------------------------

## 33. Navigation

Primary navigation (the full header on desktop; on phones a bottom tab
bar plus a menu panel — see `UI-UX.md` §16):

-   Home
-   Explore
-   Categories
-   Trending
-   Featured
-   Saved
-   Write an Article
-   Profile
-   Dashboard
-   Settings
-   Logout

Role-specific items should appear only for authorized users.

Reviewer users should see Reviewer Dashboard.

Admin users should see Admin Dashboard.

------------------------------------------------------------------------

## 34. Design Requirements

### Design Direction

**Hybrid editorial + modern social**

The UI should combine:

-   Professional college publication aesthetics.
-   Modern social interaction patterns.
-   Strong typography.
-   Comfortable article reading.
-   Clean cards.
-   Subtle animations.
-   Clear hierarchy.
-   Light/Dark mode.

### Branding

Core Coding Club is the primary public-facing brand; **C3** is its short
form, used where space is limited (compact logo, narrow mobile header,
breadcrumbs). Documentation writes it as "Core Coding Club (C3)".

College branding should be present but subtle.

The product name is:

**Core Coding Club (C3)**

Renamed from "Core Coding Committee"; the short form "CCC" used briefly
during the rename is retired in favour of C3. Technical identifiers that
carry older names — CSS custom properties (`--c3-*`), the `C3Mark`
component, asset file names (`c3-lockup.svg`), the `ccc_session` and
`ccc_vid` cookies, the `ccc` JWT issuer, the `ccc:` Redis key prefix, the
`ccc.theme` storage key, package/image names (`ccc-server`, `ccc-client`),
existing deployment URLs and the database names — are intentionally
unchanged, so the rename needs no data migration and breaks no existing
session, link or deployment.

### Theme

Support:

-   Light mode
-   Dark mode

Persist user preference.

### Responsive Scope

C3 uses a mobile-first responsive design strategy with progressive
enhancement for tablet and desktop. Every screen works from 320px wide
upwards without horizontal scrolling; layouts are built for the phone first
and gain columns, rails and sticky aids as space allows. `UI-UX.md` §16 holds
the detailed rules.

(This supersedes the original desktop-first MVP scope, at the product
owner's direction during the UI/UX redesign.)

------------------------------------------------------------------------

## 35. Suggested Technology Stack

### Frontend

-   React
-   TypeScript
-   Tailwind CSS
-   React Router or equivalent routing
-   TipTap editor

### Backend

-   Node.js
-   Express
-   TypeScript

### Database

-   MongoDB
-   Mongoose

### Authentication

-   JWT
-   HTTP-only cookies
-   Secure password hashing

### Media

-   Cloudinary or equivalent image-storage provider

### Email

-   Transactional email provider for:
    -   Email verification
    -   Password reset
    -   Teacher-related account workflow if needed

### API

REST API.

### Version Control

Git + GitHub.

### Deployment

Not decided yet.

------------------------------------------------------------------------

## 36. High-Level System Architecture

``` text
                         ┌───────────────────────┐
                         │       Public User     │
                         └───────────┬───────────┘
                                     │
                         ┌───────────▼───────────┐
                         │   React + TypeScript   │
                         │       Frontend        │
                         └───────────┬───────────┘
                                     │ REST API
                         ┌───────────▼───────────┐
                         │ Node.js + Express      │
                         │ TypeScript Backend     │
                         └───────────┬───────────┘
                                     │
          ┌──────────────────────────┼─────────────────────────┐
          │                          │                         │
 ┌────────▼────────┐       ┌────────▼────────┐       ┌───────▼────────┐
 │ Authentication  │       │ Article/Review  │       │ Social System  │
 │ & Authorization │       │    Services     │       │                │
 └────────┬────────┘       └────────┬────────┘       └───────┬────────┘
          │                         │                        │
          └─────────────────────────┼────────────────────────┘
                                    │
                           ┌────────▼────────┐
                           │    MongoDB      │
                           │    Mongoose     │
                           └─────────────────┘
                                    │
                 ┌──────────────────┼──────────────────┐
                 │                  │                  │
          ┌──────▼──────┐    ┌──────▼──────┐    ┌──────▼──────┐
          │ Cloudinary  │    │ Email       │    │ Scheduler   │
          │ Images      │    │ Provider    │    │ Publishing  │
          └─────────────┘    └─────────────┘    └─────────────┘
```

------------------------------------------------------------------------

## 37. Core Backend Modules

Suggested modules:

``` text
server/
├── auth/
├── users/
├── articles/
├── articleVersions/
├── reviews/
├── comments/
├── likes/
├── reposts/
├── bookmarks/
├── categories/
├── tags/
├── reports/
├── analytics/
├── publishing/
├── featured/
├── trending/
├── admin/
├── uploads/
├── auditLogs/
└── common/
```

------------------------------------------------------------------------

## 38. Suggested Frontend Structure

``` text
client/
├── src/
│   ├── components/
│   ├── pages/
│   ├── layouts/
│   ├── features/
│   │   ├── auth/
│   │   ├── articles/
│   │   ├── editor/
│   │   ├── reviews/
│   │   ├── comments/
│   │   ├── profiles/
│   │   ├── dashboard/
│   │   ├── admin/
│   │   └── explore/
│   ├── hooks/
│   ├── services/
│   ├── store/
│   ├── types/
│   ├── utils/
│   └── routes/
└── ...
```

------------------------------------------------------------------------

## 39. Suggested MongoDB Collections

Initial data model may include:

### users

Stores:

-   Identity
-   Authentication data
-   Role
-   Profile information
-   Account status
-   Teacher approval status
-   Username
-   Username history

### articles

Stores:

-   Author reference
-   Title
-   Current content/version reference
-   Category
-   Tags
-   Status
-   Reviewer assignment
-   Review lock
-   Publication schedule
-   Publication metadata
-   Engagement counters
-   Featured status
-   Removal state

### articleVersions

Stores:

-   Article reference
-   Version number
-   Content
-   Created by
-   Created timestamp
-   Submission state

### reviews

Stores:

-   Article reference
-   Version reference
-   Reviewer reference
-   Inline comments
-   Overall feedback
-   Decision
-   Created/updated timestamps

### comments

Stores:

-   Article reference
-   User reference
-   Parent comment reference
-   Content
-   Edited state
-   Likes
-   Report state
-   Timestamps

### likes

Stores:

-   User reference
-   Article/comment reference
-   Timestamp

### reposts

Stores:

-   User reference
-   Original article reference
-   Timestamp

### bookmarks

Stores:

-   User reference
-   Article reference
-   Timestamp

### views/analytics

Stores view events or aggregated analytics.

### categories

Stores:

-   Name
-   Slug
-   Description if needed
-   Order
-   Active state

### tags

Stores:

-   Name
-   Normalized name
-   Slug
-   Usage data

### reports

Stores:

-   Reporter
-   Target type
-   Target reference
-   Reason
-   Status
-   Admin action
-   Timestamps

### removalRequests

Stores:

-   User
-   Article
-   Reason
-   Status
-   Admin decision
-   Timestamps

### auditLogs

Stores important administrative/reviewer actions.

------------------------------------------------------------------------

## 40. API Design Principles

Use REST APIs with:

-   Consistent response structures.
-   Proper HTTP status codes.
-   Request validation.
-   Authentication middleware.
-   Role/permission middleware.
-   Error-handling middleware.
-   Rate limiting.
-   Pagination for large lists.
-   Search/filter parameters.
-   Server-side authorization.

Potential API groups:

``` text
/api/auth
/api/users
/api/articles
/api/articles/:id/versions
/api/reviews
/api/comments
/api/likes
/api/reposts
/api/bookmarks
/api/categories
/api/tags
/api/reports
/api/analytics
/api/publishing
/api/admin
```

------------------------------------------------------------------------

## 41. Authorization Rules

Authorization must always be enforced on the backend.

Examples:

-   A user can edit only their own draft/article version unless a
    privileged role is explicitly allowed.
-   A user can edit/delete only their own comments.
-   A Reviewer can act only on articles they have successfully claimed.
-   A different Reviewer cannot modify another Reviewer's active review.
-   Admin can override reviewer locks.
-   Only authorized Admins can approve teachers.
-   Only Admin/authorized Reviewer actions can affect publication
    workflow according to defined permissions.
-   Public users cannot invoke authenticated APIs.

------------------------------------------------------------------------

## 42. Data Integrity Requirements

The backend should enforce:

-   Unique college email.
-   Unique username.
-   Unique active like per user/article.
-   Unique active bookmark per user/article.
-   Unique repost per user/article where desired.
-   Atomic article claiming.
-   Valid article state transitions.
-   Valid review-to-version relationships.
-   Referential consistency between users and content.
-   Safe scheduled publication state transitions.

------------------------------------------------------------------------

## 43. Performance Requirements

Initial target:

-   Fast initial page load on desktop.
-   Paginated article feeds.
-   Lazy loading of images.
-   Optimized image sizes.
-   Database indexes for common searches.
-   Avoid loading full article bodies in feed listings.
-   Efficient counters for likes/comments/reposts/views.
-   Debounced search.
-   Efficient reviewer queue queries.

The exact performance targets can be finalized during
implementation/testing.

------------------------------------------------------------------------

## 44. Accessibility Requirements

The UI should aim for:

-   Keyboard navigation.
-   Proper semantic HTML.
-   Visible focus states.
-   Accessible form labels.
-   Adequate text contrast.
-   Alt text for meaningful images.
-   Clear error messages.
-   Accessible buttons and interactive controls.

------------------------------------------------------------------------

## 45. Auditability

Important actions should be logged, including:

-   Teacher approval/rejection.
-   Reviewer assignment.
-   Reviewer lock override.
-   Article approval.
-   Article rejection.
-   Publication.
-   Unpublication.
-   Featured status changes.
-   Moderation actions.
-   Account deletion decisions.

Audit logs should be restricted to authorized administrative users.

------------------------------------------------------------------------

## 46. MVP Acceptance Criteria

The MVP is considered functionally complete when:

### Authentication

-   [ ] Only college email domains can register.
-   [ ] Students can register and activate after verification.
-   [ ] Teachers require Admin approval.
-   [ ] Login works securely.
-   [ ] Password reset works.
-   [ ] Remember Me works appropriately.
-   [ ] Role-based authorization prevents privilege escalation.

### Articles

-   [ ] Users can create drafts.
-   [ ] Drafts autosave.
-   [ ] Rich editor works.
-   [ ] Images can be uploaded securely.
-   [ ] Categories/tags work.
-   [ ] Users can submit articles.
-   [ ] Article status is correctly tracked.
-   [ ] Versions are preserved.

### Reviews

-   [ ] Reviewers can see available articles.
-   [ ] Only one Reviewer can claim an article at a time.
-   [ ] Claimed articles are locked.
-   [ ] Timeout releases abandoned claims.
-   [ ] Admin can override locks.
-   [ ] Inline feedback works.
-   [ ] Overall feedback works.
-   [ ] Request Changes works.
-   [ ] Reject works.
-   [ ] Approve works.
-   [ ] Review history is preserved.

### Publishing

-   [ ] Approved articles can be published immediately.
-   [ ] Approved articles can be scheduled.
-   [ ] Scheduled articles publish at the configured time.
-   [ ] Unapproved articles cannot be published.

### Social

-   [ ] Likes work.
-   [ ] Comments work.
-   [ ] Replies work.
-   [ ] Comment editing displays Edited.
-   [ ] Comment reporting works.
-   [ ] Reposts work.
-   [ ] Bookmarks work.
-   [ ] Sharing works.
-   [ ] Article reporting works.

### Profiles

-   [ ] Public profiles work.
-   [ ] Unique usernames work.
-   [ ] Username changes work.
-   [ ] Old profile URLs redirect.
-   [ ] Published articles appear on profiles.
-   [ ] Archived profiles preserve publication attribution.

### Analytics

-   [ ] Article views are tracked.
-   [ ] Public users cannot see article view counts.
-   [ ] Article owners can see their own view counts.
-   [ ] Admin can access platform analytics.

### Admin

-   [ ] Admin can manage users.
-   [ ] Admin can approve teachers.
-   [ ] Admin can assign/revoke reviewers.
-   [ ] Admin can manage articles.
-   [ ] Admin can manage categories/tags.
-   [ ] Admin can manage review locks.
-   [ ] Admin can manage reports.
-   [ ] Admin can manage featured content.
-   [ ] Admin can access analytics.

------------------------------------------------------------------------

## 47. Development Roadmap

### Phase 1 --- Project Foundation

-   Initialize MERN + TypeScript repositories.
-   Configure frontend.
-   Configure backend.
-   Configure environment variables.
-   Configure MongoDB.
-   Configure ESLint/formatting.
-   Configure Git/GitHub workflow.

### Phase 2 --- Authentication

-   Registration.
-   College email validation.
-   Email verification.
-   Login.
-   Logout.
-   Remember Me.
-   Password reset.
-   Role system.
-   Teacher approval.

### Phase 3 --- Profiles and User Management

-   Profile page.
-   Edit profile.
-   Username system.
-   Public profile URLs.
-   Username history.
-   Archived accounts.

### Phase 4 --- Article Editor

-   TipTap integration.
-   Article creation.
-   Drafts.
-   Autosave.
-   Image uploads.
-   Categories.
-   Tags.
-   Preview.

### Phase 5 --- Article Workflow

-   Submission.
-   Status system.
-   Article versioning.
-   Student dashboard.

### Phase 6 --- Reviewer System

-   Reviewer authorization.
-   Reviewer dashboard.
-   Article claim/lock.
-   Timeout.
-   Admin override.
-   Inline feedback.
-   Overall feedback.
-   Review history.
-   Approve/request changes/reject.

### Phase 7 --- Publishing

-   Admin publishing interface.
-   Immediate publication.
-   Scheduled publication.
-   Published article pages.
-   Featured articles.

### Phase 8 --- Social Features

-   Likes.
-   Comments.
-   Replies.
-   Comment likes.
-   Reposts.
-   Bookmarks.
-   Sharing.
-   Reports.

### Phase 9 --- Discovery

-   Explore.
-   Search.
-   Categories.
-   Tags.
-   Trending.
-   Featured.
-   Basic personalized feed.

### Phase 10 --- Analytics and Moderation

-   View tracking.
-   Owner analytics.
-   Admin analytics.
-   Article reports.
-   Comment reports.
-   Removal requests.
-   Audit logs.

### Phase 11 --- UI Polish and Security

-   Light/Dark mode.
-   Accessibility.
-   Loading states.
-   Error handling.
-   Security review.
-   Rate limiting.
-   Upload security.
-   API validation.
-   Performance optimization.

### Phase 12 --- Testing and Deployment

-   Unit tests.
-   API tests.
-   Integration tests.
-   End-to-end testing.
-   Security testing.
-   Production configuration.
-   Deployment.
-   Monitoring.
-   Backup strategy.

------------------------------------------------------------------------

## 48. Future Enhancements

Potential post-MVP features:

-   PWA/mobile app.
-   Email notifications.
-   Push notifications.
-   Direct messaging.
-   Bookmark folders.
-   Reading history.
-   Advanced recommendation engine.
-   Video support.
-   Document attachments.
-   Advanced moderation.
-   Account suspension/ban workflows.
-   Editorial teams.
-   Multiple reviewer stages.
-   Plagiarism detection.
-   AI-assisted grammar checking.
-   AI-assisted article summarization.
-   Newsletter generation.
-   College event integrations.
-   Advanced author analytics.
-   Publication issues/editions.
-   Digital magazine/PDF generation.

------------------------------------------------------------------------

## 49. Key Product Principles

1.  **Publication quality first** --- every public article passes
    through the editorial workflow.
2.  **Author attribution** --- published articles always retain author
    identity.
3.  **Controlled permissions** --- users only receive permissions
    appropriate to their role.
4.  **Transparent review** --- authors can understand and respond to
    reviewer feedback.
5.  **Version preservation** --- revisions should not destroy editorial
    history.
6.  **Public accessibility** --- published knowledge should be readable
    without requiring an account.
7.  **Social interaction without follower mechanics** --- the platform
    encourages discussion without becoming a follower-based social
    network.
8.  **Admin oversight** --- important publication and moderation actions
    remain controllable.
9.  **Security by design** --- authentication, authorization,
    validation, and upload security are part of the architecture from
    the beginning.
10. **Extensibility** --- MVP decisions should not block future
    features.

------------------------------------------------------------------------

## 50. Open Decisions

The following items remain intentionally undecided and can be finalized
during technical implementation:

-   Final public product name.
-   Exact official college email domain.
-   Final college branding assets.
-   Final visual color palette.
-   Exact review timeout value.
-   Exact trending-score formula.
-   Exact image size limits.
-   Final email provider.
-   Final Cloudinary/storage configuration.
-   Final deployment/hosting provider.
-   Final production domain.
-   Detailed Admin vs Reviewer permission matrix.
-   Final MongoDB indexes.
-   Final analytics implementation.

------------------------------------------------------------------------

## 51. Summary

C3 is planned as a **professional, mobile-first responsive college
publication platform** built with the MERN stack and TypeScript.

The MVP combines:

**College publication** + **structured editorial review** + **versioned
article editing** + **scheduled publishing** + **modern social
interactions** + **public article discovery** + **role-based
administration**

The core experience is:

``` text
             ┌─────────────────┐
             │  Student/Teacher │
             └────────┬────────┘
                      │
                 Create Article
                      │
                      ▼
                  Save Draft
                      │
                      ▼
                 Submit Review
                      │
                      ▼
             ┌──────────────────┐
             │     Reviewer     │
             │ Claim & Review   │
             └────────┬─────────┘
                      │
          ┌───────────┼───────────┐
          ▼           ▼           ▼
      Changes      Rejected    Approved
      Requested        │           │
          │            │           ▼
          ▼            │       Schedule
       Revise          │           │
          │            │           ▼
          └──────► Resubmit     PUBLISHED
                                  │
                                  ▼
                         Public Article Feed
                                  │
                 ┌────────────────┼────────────────┐
                 ▼                ▼                ▼
               Like            Comment           Repost
                 │                │                │
                 └────────────────┼────────────────┘
                                  ▼
                             Engagement
```

This PRD is the baseline for the technical architecture, database
schema, UI/UX design, API specification, and implementation plan.
