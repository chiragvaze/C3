# CCC — UI/UX Specification

**Design:** Hybrid editorial + modern social  
**Scope:** Desktop-first MVP

## 1. Principles
- Articles are the visual priority.
- Professional college-publication feel.
- Modern but restrained interactions.
- Strong typography and whitespace.
- Clear status indicators.
- Light/dark mode.
- Subtle animation.
- Avoid excessive visual effects.

## 2. Navigation
```text
CCC
Home
Explore
Categories
Trending
Featured
Saved
Write an Article
Profile
Dashboard
Settings
Logout
```
Reviewer gets Review Dashboard. Admin gets Admin Dashboard.

## 3. Landing Page
Header → CCC introduction → Featured → Latest → Trending → Categories → About → How it works → Footer.

## 4. Home
```text
Featured
↓
Trending
↓
Latest feed
↓
Categories
↓
Personalized content
```

## 5. Article Card
Show:
- author/avatar
- category
- title
- excerpt
- publication date
- suitable first image as preview if available
- likes/comments/reposts
- save/share

Do not show views publicly.

## 6. Article Page
Author → category → title → date → content → like/comment/repost/share/save → discussion.

Use comfortable long-form reading width.

## 7. Editor
```text
Back
Title
TipTap editor
Category
Tags
Save Draft
Preview
Submit
```
Show `Saving...` / `Saved`.

## 8. Reviewer View
Article + version + author + review tools + deadline + inline feedback + overall feedback + Request Changes / Reject / Approve.

## 9. Dashboards

Student/Teacher:
- Overview
- My Articles
- Drafts
- Under Review
- Changes Requested
- Approved
- Published
- Rejected
- Create Article
- Saved
- Review History
- Analytics
- Profile Settings

Reviewer:
- Available
- My Reviews
- Current
- Changes Requested
- Approved
- Rejected
- Completed
- Review History
- Deadlines
- Featured Nominations

Admin:
- Overview
- Users
- Articles
- Reviews
- Reports
- Removal Requests
- Categories
- Tags
- Featured
- Analytics
- Settings

## 10. Profile
Avatar, full name, username, department, year, bio, social links, published articles. Do not expose email/password.

## 11. Comments
Comment → Like / Reply / Edit / Delete / Report. Edited comments show `Edited`; deleted comments may show `Comment removed`.

## 12. States
Every data list needs:
- loading
- empty
- error
- success where relevant

Use skeletons for feeds and tables.

## 13. Forms
Use visible labels, inline validation, disabled/loading submit, accessible controls.

## 14. Theme
Light + Dark. Persist preference. Use semantic theme tokens.

Implemented in Phase 12. The tokens are declared once in `client/src/index.css`
(`@theme inline` over CSS variables) and every component uses the semantic name
— `bg-surface`, `text-muted`, `border-line` — never a palette shade, so light
and dark are the same components with different values underneath. The reader's
choice is light, dark, or follow-the-system (the default), stored in
`localStorage`; nothing about it is sent to the server.

## 15. Accessibility
Semantic HTML, keyboard navigation, focus states, labels, contrast, alt text, heading hierarchy, accessible dialogs.

## 16. Responsive Scope
Desktop-first MVP. Avoid architecture that blocks future responsive/mobile work.

Phase 12 went further than this baseline at the product owner's direction: every
screen is now laid out for phone, tablet and desktop rather than only kept
unblocked for later. Navigation collapses into a panel below `lg`, dialogs
become bottom sheets on a phone, and the data tables (analytics, the audit log)
re-render as stacked cards below `md` instead of scrolling sideways. Desktop
remains the primary target — `PRD.md` §4 still excludes a mobile-first
implementation — but no screen is desktop-only.

## 17. Branding
CCC is primary. College branding is subtle. Final name/logo/colors remain replaceable.
