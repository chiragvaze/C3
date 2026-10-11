import type { IconName } from '../../components/ui/Icon';

/**
 * The Core Coding Club ecosystem: the stages a piece of writing — and its writer — moves
 * through. Every stage names something the product actually does; the
 * descriptions point at real features, not aspirations.
 */
export interface EcosystemStage {
  key: string;
  label: string;
  icon: IconName;
}

export const ECOSYSTEM: readonly EcosystemStage[] = [
  { key: 'write', label: 'Write', icon: 'pen' },
  { key: 'review', label: 'Review', icon: 'check' },
  { key: 'collaborate', label: 'Collaborate', icon: 'comment' },
  { key: 'publish', label: 'Publish', icon: 'send' },
  { key: 'grow', label: 'Grow', icon: 'trending' },
];

/** The identity section's six pillars, each tied to shipped functionality. */
export interface Pillar {
  key: string;
  label: string;
  title: string;
  body: string;
  icon: IconName;
  to: string;
  linkLabel: string;
}

export const PILLARS: readonly Pillar[] = [
  {
    key: 'write',
    label: 'Write',
    title: 'A real editor, not a text box',
    body: 'Headings, code blocks, lists and links — drafts save as you type, and every submitted version is kept.',
    icon: 'pen',
    to: '/write',
    linkLabel: 'Open the editor',
  },
  {
    key: 'review',
    label: 'Review',
    title: 'Peer review by club reviewers',
    body: 'A reviewer claims your article, leaves inline notes on exact passages, and decides: approve, request changes, or reject.',
    icon: 'check',
    to: '/featured',
    linkLabel: 'See reviewed work',
  },
  {
    key: 'learn',
    label: 'Learn',
    title: 'An archive worth reading',
    body: 'Explore by category and tag, follow the topics you care about, and see what is trending this fortnight.',
    icon: 'bookOpen',
    to: '/explore',
    linkLabel: 'Explore articles',
  },
  {
    key: 'share',
    label: 'Share',
    title: 'Pass good writing on',
    body: 'Repost to your profile, save for later, or share a link — or a single quoted passage — anywhere.',
    icon: 'share',
    to: '/trending',
    linkLabel: 'What is trending',
  },
  {
    key: 'collaborate',
    label: 'Collaborate',
    title: 'Conversations that improve the work',
    body: 'Threaded comments and replies on every article, and reviewer feedback you can answer with a new version.',
    icon: 'comment',
    to: '/articles',
    linkLabel: 'Join a discussion',
  },
  {
    key: 'grow',
    label: 'Grow',
    title: 'A public record of your work',
    body: 'Published articles stay in the archive under your name, on a profile that reads like a portfolio.',
    icon: 'trending',
    to: '/register',
    linkLabel: 'Start your profile',
  },
];
