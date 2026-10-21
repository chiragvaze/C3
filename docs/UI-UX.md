# Core Coding Club (C3) — UI/UX Specification

**Design:** Hybrid editorial + modern social  
**Scope:** Mobile-first responsive MVP (progressively enhanced for tablet and desktop — see §16)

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
C3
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
Header → C3 introduction → Featured → Latest → Trending → Categories → About → How it works → Footer.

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

**Visual direction — "warm editorial campus publication".** Light mode is warm
paper (`canvas`/`surface`) with deep navy ink; dark mode is a calm graphite,
designed in its own right rather than inverted. Primary buttons are deep navy
(`brand`); one blue (`accent`) carries links, focus and the current selection
and is used sparingly; a terracotta `warm` accent marks occasional editorial
emphasis (one word of a headline); `grove` and `sun` appear only in
illustration. The admin console renders in the dark tokens in both themes (its
frame carries the `dark` class), so it reads as a separate tool. Every text
token meets WCAG AA on the surfaces it is used on.

- **Typography:** Newsreader (serif) for page, section and article titles;
  Inter for the interface, body text and article-list titles; JetBrains Mono
  only for code and technical labels. All three are self-hosted variable
  fonts. Small spaced-capital "eyebrow" labels mark sections; uppercase is used
  nowhere else.
- **Illustration:** one campus scene (`CampusScene`, inline SVG painted from
  `--cs-*` tokens — a sunset in light mode, dusk with lit windows in dark
  mode), used as the home hero and as a faded banner on Explore, Categories,
  profile covers and the sign-in card. Loaded lazily; never per-item artwork.
- **Surfaces:** content sits on flat, bordered surfaces separated by rules and
  spacing. Shadows are reserved for what genuinely floats (menus, dialogs,
  toasts, fixed bars). No glass, glows, gradient text or cursor effects.
- **Radii:** 8px small controls, 10px buttons and inputs, 12px panels, 14px
  dialogs.
- **Motion:** short fades and transforms only; no scroll-triggered reveals or
  count-up figures. Everything is removed under `prefers-reduced-motion`.
- **Data honesty:** figures, charts and lists show real API data only, with
  honest loading and empty states — never placeholder statistics.

## 15. Accessibility
Semantic HTML, keyboard navigation, focus states, labels, contrast, alt text, heading hierarchy, accessible dialogs.

## 16. Responsive Scope
C3 uses a **mobile-first responsive design strategy with progressive
enhancement for tablet and desktop** (decided by the product owner during the
UI/UX redesign; it supersedes the earlier desktop-first baseline).

What that means in practice — and what a change must not regress:

- **Base styles target the phone.** Unprefixed utilities describe the narrow
  layout; `sm:`/`md:`/`lg:`/`xl:` add to it for wider screens. A new screen is
  built narrow first, then enhanced — not built wide and squeezed down.
- **Supported widths: 320px and up**, with no horizontal page scrolling at any
  width. Content that genuinely needs width (code blocks, the contribution
  grid, chip rows) scrolls inside its own container instead.
- **Navigation:** below `lg`, a bottom tab bar plus a menu panel; the full
  header navigation from `lg`. The article page and the editor bring their own
  bars on a phone, and the tab bar steps aside for them.
- **Touch:** important controls are at least ~44×44px on touch screens
  (`pointer-coarse:` sizing), without enlarging cursor-sized desktop controls.
  Nothing is reachable only by hover.
- **Fixed bars respect safe areas** (`env(safe-area-inset-bottom)`), and page
  content is padded so fixed bars never cover it.
- **Dialogs become bottom sheets on a phone**, and wide data tables (analytics,
  the audit log) re-render as stacked cards below `md` rather than scrolling
  sideways.
- Desktop is a first-class *enhancement*, not the baseline: side rails, sticky
  tables of contents and multi-column layouts appear only where there is room.

## 17. Branding
C3 is primary. College branding is subtle. Final name/logo/colors remain replaceable.
