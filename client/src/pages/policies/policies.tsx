import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Placeholder as P } from './Placeholder';
import { PLACEHOLDERS as X, VERIFIED as V } from './policyFacts';

/**
 * The text of Core Coding Club's policy pages.
 *
 * Every statement about how the platform behaves describes what this
 * codebase actually does (see `policyFacts.ts` for the values used). Facts
 * only the organisation can supply are visible placeholders. These are
 * drafts: they are not legal advice and claim compliance with no particular
 * law. They must be reviewed before adoption.
 */

export type PolicySlug =
  | 'privacy-policy'
  | 'terms-of-service'
  | 'community-guidelines'
  | 'content-policy'
  | 'copyright-policy'
  | 'cookie-policy'
  | 'contact';

export interface PolicySection {
  id: string;
  heading: string;
  body: ReactNode;
}

export interface PolicyDocument {
  slug: PolicySlug;
  title: string;
  /** For the footer and the policies index. */
  shortTitle: string;
  summary: string;
  /** Legal documents carry an effective date and the legal-review notice. */
  legal: boolean;
  sections: PolicySection[];
}

const contactLine = (
  <>
    <P>{X.contactEmail}</P>
    {' · '}
    <P>{X.postalAddress}</P>
  </>
);

// ---------------------------------------------------------------------------
// Privacy Policy
// ---------------------------------------------------------------------------

const privacy: PolicyDocument = {
  slug: 'privacy-policy',
  title: 'Privacy Policy',
  shortTitle: 'Privacy',
  summary:
    'What Core Coding Club collects, why, who processes it, how long it is kept, and how to reach us about it.',
  legal: true,
  sections: [
    {
      id: 'who-we-are',
      heading: '1. Who we are',
      body: (
        <>
          <p>
            Core Coding Club (“C3”, “we”) is a publication platform for the <P>{X.college}</P>{' '}
            community, operated by <P>{X.organization}</P>. This policy explains how the platform
            handles personal information.
          </p>
          <p>
            Privacy questions and requests: <P>{X.privacyContact}</P>.
          </p>
        </>
      ),
    },
    {
      id: 'what-we-collect',
      heading: '2. Information we collect',
      body: (
        <>
          <h3>Account information</h3>
          <ul>
            <li>
              Your official college email address. Registration is limited to the college’s email
              domains, and the address is verified with a single-use link.
            </li>
            <li>
              Your password — stored only as a one-way hash (Argon2). We never store or see the
              password itself.
            </li>
            <li>
              Your full name, username (previous usernames are kept so old profile links still
              redirect), college ID, department and, for students, year of study.
            </li>
            <li>Optional profile details you add: a short bio and links to other profiles.</li>
            <li>
              Account details the platform maintains: your role (student, teacher, reviewer or
              administrator), whether your email is verified, a teacher registration’s approval
              status, whether a reviewer holds publishing permission (and which administrator
              granted it, and when), your account status, when the account was created and when you
              last signed in.
            </li>
          </ul>

          <h3>What you write and upload</h3>
          <ul>
            <li>Article drafts (saved automatically as you type), titles, categories and tags.</li>
            <li>
              Every version you submit for review. Submitted versions are kept unchanged as part of
              the article’s editorial history.
            </li>
            <li>
              Images you upload into articles. Embedded metadata — such as camera details and the
              GPS location stored in many phone photos — is removed when the image is uploaded.
            </li>
            <li>Comments and replies, reports you file and article removal requests.</li>
          </ul>

          <h3>Review information</h3>
          <ul>
            <li>
              Reviewers’ decisions, overall feedback, and inline comments, each with the passage of
              text it refers to. These are kept as the article’s review history.
            </li>
            <li>
              While a reviewer is still writing a review, their unsent comments are kept only in
              that browser tab (see the <Link to="/cookie-policy">Cookie Policy</Link>).
            </li>
          </ul>

          <h3>Activity on the platform</h3>
          <ul>
            <li>Likes, reposts, saved (bookmarked) articles and the categories you follow.</li>
            <li>
              Article views. When a published article is viewed we record a view event linked to
              your account if you are signed in, or to a random identifier in the{' '}
              <code>ccc_vid</code> cookie if you are not, so that repeated views are not counted
              twice. No IP address or device fingerprint is stored with a view. View events are
              deleted after {V.viewEventDays} days; only the total count is kept.
            </li>
          </ul>

          <h3>Security and administration records</h3>
          <ul>
            <li>
              An audit log of administrative and editorial actions — for example publishing, review
              decisions, permission changes, account approvals and moderation decisions — recording
              which account acted, on what, and when.
            </li>
            <li>
              Email verification and password reset links. Only a hash of each link’s secret is
              stored; links expire after {V.verificationLinkHours} hours and {V.resetLinkMinutes}{' '}
              minutes respectively.
            </li>
          </ul>

          <h3>Technical information</h3>
          <p>
            To deliver the service our servers necessarily receive your IP address and request
            details. The IP address (or, when you are signed in, your account) is used for
            short-lived counters that limit how often sensitive actions — such as signing in — can
            be attempted. Application logs record request identifiers, the paths requested and the
            account that performed an action; they do not record passwords, session cookies or reset
            links. Our hosting providers keep their own request logs (see section 5).
          </p>
        </>
      ),
    },
    {
      id: 'how-we-use',
      heading: '3. How we use it',
      body: (
        <ul>
          <li>To create and secure your account and keep you signed in.</li>
          <li>
            To run the editorial workflow: saving drafts, routing submissions to reviewers,
            recording decisions and feedback, and publishing approved articles.
          </li>
          <li>
            To show your published work and public profile, and to power likes, comments, reposts,
            saved articles, feeds, trending lists and search.
          </li>
          <li>To give authors their own readership figures and administrators platform totals.</li>
          <li>
            To send the emails the service needs — verification and password reset. We do not send
            marketing email.
          </li>
          <li>
            To keep the platform safe: preventing abuse, investigating reports and keeping an
            accountable record of administrative actions.
          </li>
        </ul>
      ),
    },
    {
      id: 'what-is-public',
      heading: '4. What is public',
      body: (
        <>
          <p>
            Published articles are readable by anyone, without an account, together with the
            author’s name and username. Your public profile shows your name, username, department,
            year (students), bio, links, published articles and reposts. Comments on published
            articles are public.
          </p>
          <p>
            Your email address, password, college ID and the view counts of your articles are not
            public. View counts are visible only to you and to administrators.
          </p>
        </>
      ),
    },
    {
      id: 'providers',
      heading: '5. Service providers',
      body: (
        <>
          <p>
            We use service providers to run the platform. They process information on our behalf and
            only to provide their service:
          </p>
          <ul>
            <li>
              Web application hosting — <P>provider to be confirmed, e.g. Vercel</P>
            </li>
            <li>
              API hosting — <P>provider to be confirmed, e.g. Render</P>
            </li>
            <li>
              Database — <P>provider to be confirmed, e.g. MongoDB Atlas</P>, including its backups
            </li>
            <li>
              Email delivery — <P>SMTP provider to be confirmed</P>
            </li>
            <li>
              Image storage and delivery, once enabled —{' '}
              <P>provider to be confirmed, e.g. Cloudinary</P>
            </li>
            <li>
              Optional cache and job queue — <P>Redis provider, if used</P>
            </li>
          </ul>
          <p>
            Where these providers are located and the safeguards for any transfer between countries:{' '}
            <P>to be confirmed</P>. We do not sell personal information and do not use it for
            advertising.
          </p>
        </>
      ),
    },
    {
      id: 'cookies',
      heading: '6. Cookies and browser storage',
      body: (
        <p>
          The platform uses two cookies — one to keep you signed in and one to count anonymous
          article views — and stores a few preferences in your browser. Details are in the{' '}
          <Link to="/cookie-policy">Cookie Policy</Link>.
        </p>
      ),
    },
    {
      id: 'retention',
      heading: '7. How long we keep information',
      body: (
        <>
          <ul>
            <li>Account information: for as long as the account exists.</li>
            <li>
              Archived accounts: the account record is kept so published work keeps its attribution
              under a “Former Member” profile — <P>retention period to be confirmed</P>.
            </li>
            <li>
              Article versions, review decisions, feedback and inline comments: kept as permanent
              editorial history.
            </li>
            <li>Article view events: {V.viewEventDays} days (totals are kept).</li>
            <li>
              Verification links: {V.verificationLinkHours} hours. Password reset links:{' '}
              {V.resetLinkMinutes} minutes.
            </li>
            <li>
              Uploaded images that were never saved into an article: removed after{' '}
              {V.abandonedUploadHours} hours by a cleanup task.
            </li>
            <li>
              Audit log, application logs and provider logs and backups:{' '}
              <P>retention periods to be confirmed</P>.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: 'security',
      heading: '8. How we protect it',
      body: (
        <p>
          Passwords are hashed; sessions use HTTP-only cookies sent only over HTTPS in production;
          every action is authorised on the server according to your role and ownership; sensitive
          actions are rate limited; uploaded images are checked and stripped of metadata. No system
          is perfectly secure — if you believe your account has been compromised, contact{' '}
          <P>{X.privacyContact}</P> straight away.
        </p>
      ),
    },
    {
      id: 'your-choices',
      heading: '9. Your choices and requests',
      body: (
        <>
          <ul>
            <li>
              You can correct your name, username, bio and links yourself in{' '}
              <Link to="/settings/profile">profile settings</Link>.
            </li>
            <li>
              You can ask an administrator to remove one of your published articles with{' '}
              <strong>Request removal</strong> in <Link to="/dashboard/articles">My articles</Link>.
            </li>
            <li>
              For a copy of your information, a correction you cannot make yourself, or to close
              your account, contact <P>{X.privacyContact}</P>.
            </li>
          </ul>
          <p>
            <strong>Closing an account.</strong> There is no self-service deletion. An administrator
            archives the account: you can no longer sign in, and your published articles stay in the
            college archive attributed to a “Former Member” profile.{' '}
            <P>Whether, and how, personal details are removed beyond that is to be confirmed</P>.
            Any rights you have under the law that applies to you — <P>{X.jurisdiction}</P> — are
            not limited by this policy.
          </p>
        </>
      ),
    },
    {
      id: 'eligibility',
      heading: '10. Who the platform is for',
      body: (
        <p>
          Accounts are for members of the college with an official college email address.{' '}
          <P>Minimum age and any rules for members under the age of majority to be confirmed</P>.
        </p>
      ),
    },
    {
      id: 'changes',
      heading: '11. Changes to this policy',
      body: (
        <p>
          We will update this page when our practices change, and change the “Last updated” date
          above. <P>How users are notified of material changes to be confirmed</P>.
        </p>
      ),
    },
    {
      id: 'contact',
      heading: '12. Contact',
      body: (
        <p>
          <P>{X.organization}</P> · Privacy: <P>{X.privacyContact}</P> · {contactLine}
        </p>
      ),
    },
  ],
};

// ---------------------------------------------------------------------------
// Terms of Service
// ---------------------------------------------------------------------------

const terms: PolicyDocument = {
  slug: 'terms-of-service',
  title: 'Terms of Service',
  shortTitle: 'Terms',
  summary: 'The rules for using Core Coding Club, including what happens to what you publish.',
  legal: true,
  sections: [
    {
      id: 'agreement',
      heading: '1. These terms',
      body: (
        <p>
          These terms govern your use of Core Coding Club, provided by <P>{X.organization}</P>. By
          creating an account or using the platform you agree to them, to the{' '}
          <Link to="/community-guidelines">Community Guidelines</Link> and to the{' '}
          <Link to="/content-policy">Content and Publishing Policy</Link>. The{' '}
          <Link to="/privacy-policy">Privacy Policy</Link> explains how we handle personal
          information.
        </p>
      ),
    },
    {
      id: 'eligibility',
      heading: '2. Eligibility and accounts',
      body: (
        <ul>
          <li>
            Accounts are for students and teachers with an official college email address. Teacher
            accounts are activated once an administrator approves them.
          </li>
          <li>
            Reviewer and administrator roles, and reviewers’ publishing permission, are granted only
            by administrators. They cannot be requested through registration.
          </li>
          <li>Give accurate registration details and keep them current. One account per person.</li>
        </ul>
      ),
    },
    {
      id: 'security',
      heading: '3. Keeping your account secure',
      body: (
        <p>
          You are responsible for activity on your account. Use a strong password you do not use
          elsewhere, do not share your account, and sign out on shared computers. Tell us at{' '}
          <P>{X.contactEmail}</P> if you suspect someone else has access.
        </p>
      ),
    },
    {
      id: 'your-content',
      heading: '4. Your content and the licence you give us',
      body: (
        <>
          <p>
            <strong>You keep ownership</strong> of the articles, images and comments you create. We
            do not claim ownership of them.
          </p>
          <p>
            So that the platform can operate, you give <P>{X.organization}</P> a non-exclusive,
            royalty-free licence to store, reproduce, format and display your content on Core Coding
            Club — including showing excerpts and images in listings, feeds and search, and keeping
            submitted versions as editorial history. For an article that is published, the licence
            also covers keeping it available in the college archive, including after your account is
            archived, unless it is removed under the{' '}
            <Link to="/content-policy">Content and Publishing Policy</Link>.{' '}
            <P>Scope, territory and duration of the licence to be confirmed by legal review</P>.
          </p>
          <p>
            You confirm that you have the right to submit what you upload, and that it does not
            infringe anyone else’s rights (see the{' '}
            <Link to="/copyright-policy">Copyright Policy</Link>).
          </p>
        </>
      ),
    },
    {
      id: 'editorial',
      heading: '5. Review and publishing decisions',
      body: (
        <p>
          Submitting an article does not guarantee it will be published. Reviewers may request
          changes, approve or reject it, and administrators — or reviewers they have granted
          publishing permission — decide when an approved article is published. The process is
          described in the <Link to="/content-policy">Content and Publishing Policy</Link>.
        </p>
      ),
    },
    {
      id: 'conduct',
      heading: '6. What you must not do',
      body: (
        <ul>
          <li>Break the law, or the Community Guidelines.</li>
          <li>Post content you do not have the right to share, or that plagiarises others.</li>
          <li>Harass, threaten or impersonate anyone.</li>
          <li>Upload malicious files or try to bypass the platform’s checks.</li>
          <li>
            Attempt to access accounts, data or functions you are not authorised to use, probe for
            vulnerabilities without permission, or disrupt the service — including automated
            scraping or flooding.
          </li>
          <li>Misuse reviewer or publishing permissions.</li>
        </ul>
      ),
    },
    {
      id: 'enforcement',
      heading: '7. Removing content and suspending accounts',
      body: (
        <p>
          Administrators may remove comments, unpublish articles, issue warnings and archive
          accounts that break these terms or the guidelines, and may act on reports from other
          members. An archived account cannot sign in. Where we can, we will tell you why.{' '}
          <P>Notice and review procedure to be confirmed</P>.
        </p>
      ),
    },
    {
      id: 'third-parties',
      heading: '8. Third-party services and links',
      body: (
        <p>
          The platform relies on service providers (listed in the{' '}
          <Link to="/privacy-policy">Privacy Policy</Link>) and articles may link to other websites.
          We are not responsible for third-party sites.
        </p>
      ),
    },
    {
      id: 'availability',
      heading: '9. Availability',
      body: (
        <p>
          We aim to keep Core Coding Club available but do not guarantee uninterrupted service.
          Features may change. Keep your own copy of anything important you write.
        </p>
      ),
    },
    {
      id: 'liability',
      heading: '10. Disclaimers and limitation of liability',
      body: (
        <p>
          <P>Disclaimer and limitation-of-liability wording to be drafted under {X.jurisdiction}</P>
          . Articles express their authors’ views, not those of <P>{X.organization}</P>.
        </p>
      ),
    },
    {
      id: 'changes',
      heading: '11. Changes to these terms',
      body: (
        <p>
          We may update these terms; the “Last updated” date above will change.{' '}
          <P>How users are notified of material changes to be confirmed</P>.
        </p>
      ),
    },
    {
      id: 'law',
      heading: '12. Governing law',
      body: (
        <p>
          <P>{X.jurisdiction}</P>.
        </p>
      ),
    },
    {
      id: 'contact',
      heading: '13. Contact',
      body: <p>{contactLine}</p>,
    },
  ],
};

// ---------------------------------------------------------------------------
// Community Guidelines
// ---------------------------------------------------------------------------

const guidelines: PolicyDocument = {
  slug: 'community-guidelines',
  title: 'Community Guidelines',
  shortTitle: 'Community guidelines',
  summary:
    'How authors, reviewers and administrators are expected to treat each other and the work.',
  legal: false,
  sections: [
    {
      id: 'respect',
      heading: 'Be respectful',
      body: (
        <p>
          Critique ideas, not people. Comments, replies and review feedback should be specific,
          constructive and courteous — the aim is better writing.
        </p>
      ),
    },
    {
      id: 'original',
      heading: 'Publish your own work, honestly',
      body: (
        <ul>
          <li>
            <strong>No plagiarism.</strong> Write in your own words; quote sparingly and say where a
            quote comes from.
          </li>
          <li>
            <strong>No fabricated sources.</strong> Cite sources that exist and that say what you
            claim. Do not invent data, quotations or references.
          </li>
          <li>
            <strong>Respect copyright.</strong> Only upload images and text you have the right to
            publish (see the <Link to="/copyright-policy">Copyright Policy</Link>).
          </li>
        </ul>
      ),
    },
    {
      id: 'not-allowed',
      heading: 'Not allowed',
      body: (
        <ul>
          <li>Harassment, bullying, threats, hate or discrimination.</li>
          <li>Spam, advertising, link farming or repetitive posting.</li>
          <li>Sharing someone else’s personal information.</li>
          <li>Malicious uploads — files disguised as images, or anything meant to harm readers.</li>
          <li>Impersonating another person.</li>
        </ul>
      ),
    },
    {
      id: 'reviewers',
      heading: 'For reviewers',
      body: (
        <ul>
          <li>
            Judge the work, not the author. Do not review work where you have a conflict of interest
            — you can never review your own.
          </li>
          <li>
            Explain decisions: requesting changes or rejecting always needs a reason. Use inline
            comments to point at the exact passage.
          </li>
          <li>
            Release a claimed article you cannot finish so another reviewer can take it. Claims
            expire after {V.reviewLockMinutes} minutes by default.
          </li>
          <li>Keep unpublished submissions confidential. Do not copy, share or reuse them.</li>
        </ul>
      ),
    },
    {
      id: 'publishers',
      heading: 'For reviewers with publishing permission',
      body: (
        <ul>
          <li>Publish or schedule only articles that have been approved through review.</li>
          <li>
            Never publish your own article — the platform refuses it — and do not ask others to
            bypass review for you.
          </li>
          <li>
            Publishing permission is a trust granted by administrators. Misusing it is a breach of
            these guidelines, and administrators can revoke it immediately.
          </li>
        </ul>
      ),
    },
    {
      id: 'reporting',
      heading: 'Reporting a problem',
      body: (
        <p>
          Use the <strong>Report</strong> option on an article or comment. Reports go to the
          administrators, who review them. For anything else, see{' '}
          <Link to="/contact">Contact and report an issue</Link>.
        </p>
      ),
    },
    {
      id: 'enforcement',
      heading: 'How we enforce these guidelines',
      body: (
        <p>
          Depending on what happened, administrators may dismiss a report, remove a comment,
          unpublish an article, warn a member, revoke reviewer or publishing permission, or archive
          an account. Actions are recorded in an audit log.
        </p>
      ),
    },
  ],
};

// ---------------------------------------------------------------------------
// Content and Publishing Policy
// ---------------------------------------------------------------------------

const content: PolicyDocument = {
  slug: 'content-policy',
  title: 'Content and Publishing Policy',
  shortTitle: 'Content & publishing',
  summary: 'How articles move from draft to publication, and how they are corrected or removed.',
  legal: false,
  sections: [
    {
      id: 'submitting',
      heading: 'Submitting an article',
      body: (
        <ul>
          <li>Any signed-in student or approved teacher can write an article.</li>
          <li>
            Drafts save automatically and are private to you until you submit. You can withdraw a
            submission while it waits for, or is in, review.
          </li>
          <li>
            Images must be JPEG, PNG or WebP, up to {V.maxImageMegabytes} MB, with a text
            description (alt text) unless purely decorative.
          </li>
          <li>Choose a category and tags so readers can find your work.</li>
        </ul>
      ),
    },
    {
      id: 'review',
      heading: 'Editorial review',
      body: (
        <p>
          A reviewer claims your submission, which locks it to them for a limited time so two
          reviewers never work on it at once. They reach one of three decisions: approve, request
          changes, or reject. Requesting changes and rejecting always come with a reason.
        </p>
      ),
    },
    {
      id: 'revisions',
      heading: 'Revisions and inline comments',
      body: (
        <>
          <p>
            When changes are requested you start a new version and resubmit. Earlier versions —
            including the one the reviewer read — are kept unchanged.
          </p>
          <p>
            Reviewers can attach comments to specific passages. You will see those passages
            highlighted. As you revise, a comment whose passage you have changed is marked “Passage
            changed”; the comment itself is kept. This marking is information for you, not a
            decision — only the next review decides whether the change addressed it.
          </p>
        </>
      ),
    },
    {
      id: 'decisions',
      heading: 'Approval and rejection',
      body: (
        <p>
          An approved article is ready to publish. A rejected article cannot be resubmitted; you are
          welcome to write a new one. <P>Appeal process for decisions, if any, to be confirmed</P>.
        </p>
      ),
    },
    {
      id: 'publishing',
      heading: 'Publishing',
      body: (
        <ul>
          <li>
            Only approved articles can be published. Administrators — and reviewers to whom an
            administrator has granted publishing permission — can publish an approved article
            immediately or schedule it. A reviewer can never publish their own article.
          </li>
          <li>A scheduled article stays private until its time arrives.</li>
          <li>Featured articles are nominated by reviewers and approved by administrators.</li>
          <li>
            Published articles keep their original author attribution and stay in the college
            archive.
          </li>
        </ul>
      ),
    },
    {
      id: 'corrections',
      heading: 'Corrections to published articles',
      body: (
        <p>
          A published article cannot be edited in place. To correct one, contact{' '}
          <P>{X.contactEmail}</P>; an administrator can unpublish it if needed.{' '}
          <P>Correction procedure to be confirmed</P>.
        </p>
      ),
    },
    {
      id: 'removal',
      heading: 'Removal',
      body: (
        <ul>
          <li>
            Authors can request removal of their own published article from{' '}
            <Link to="/dashboard/articles">My articles</Link>. An administrator reviews each
            request.
          </li>
          <li>
            Administrators can unpublish an article that breaks these policies, including after a
            report. Unpublishing takes it off public view; its record and history are kept.
          </li>
        </ul>
      ),
    },
  ],
};

// ---------------------------------------------------------------------------
// Copyright Policy
// ---------------------------------------------------------------------------

const copyright: PolicyDocument = {
  slug: 'copyright-policy',
  title: 'Copyright and Intellectual Property Policy',
  shortTitle: 'Copyright',
  summary:
    'Who owns what is published here, and how to report material that infringes your rights.',
  legal: true,
  sections: [
    {
      id: 'ownership',
      heading: 'Your work stays yours',
      body: (
        <p>
          Authors keep the copyright in what they write and upload. Publishing on Core Coding Club
          grants only the limited licence described in the{' '}
          <Link to="/terms-of-service">Terms of Service</Link>.
        </p>
      ),
    },
    {
      id: 'others',
      heading: 'Using other people’s work',
      body: (
        <ul>
          <li>Only upload images and text you created or have permission to use.</li>
          <li>Quote briefly, mark quotations clearly and credit the source.</li>
          <li>
            Respect licence terms of open material you reuse, such as attribution requirements.
          </li>
        </ul>
      ),
    },
    {
      id: 'reporting',
      heading: 'Reporting infringement',
      body: (
        <>
          <p>
            If you believe material on the platform infringes your copyright, use the Report option
            on the article or write to <P>{X.copyrightContact}</P> with:
          </p>
          <ul>
            <li>the link to the article or comment;</li>
            <li>the work you believe is infringed;</li>
            <li>your contact details; and</li>
            <li>a statement that the information in your notice is accurate.</li>
          </ul>
          <p>
            Administrators may unpublish or remove material while a report is considered.{' '}
            <P>Formal notice and counter-notice procedure under {X.jurisdiction} to be confirmed</P>
            .
          </p>
        </>
      ),
    },
    {
      id: 'repeat',
      heading: 'Repeated infringement',
      body: (
        <p>
          Accounts that repeatedly post infringing material may be archived under the{' '}
          <Link to="/community-guidelines">Community Guidelines</Link>.
        </p>
      ),
    },
  ],
};

// ---------------------------------------------------------------------------
// Cookie Policy
// ---------------------------------------------------------------------------

const cookies: PolicyDocument = {
  slug: 'cookie-policy',
  title: 'Cookie Policy',
  shortTitle: 'Cookies',
  summary: 'The two cookies Core Coding Club sets, and what it keeps in your browser.',
  legal: true,
  sections: [
    {
      id: 'cookies',
      heading: 'Cookies we set',
      body: (
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th scope="col">Cookie</th>
                <th scope="col">Purpose</th>
                <th scope="col">Lifetime</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>ccc_session</code>
                </td>
                <td>
                  Keeps you signed in. Strictly necessary. HTTP-only (page scripts cannot read it)
                  and sent only over HTTPS in production.
                </td>
                <td>
                  Until you close the browser, or {V.rememberMeDays} days with “Remember me”.
                  Removed when you sign out.
                </td>
              </tr>
              <tr>
                <td>
                  <code>ccc_vid</code>
                </td>
                <td>
                  A random identifier for readers who are not signed in, used only so that the same
                  reader’s repeated views of an article are not counted twice. HTTP-only; never used
                  for advertising or shared.
                </td>
                <td>{V.viewEventDays} days</td>
              </tr>
            </tbody>
          </table>
          <p>
            <P>Legal review: whether ccc_vid requires consent in {X.jurisdiction}</P>.
          </p>
        </div>
      ),
    },
    {
      id: 'storage',
      heading: 'Stored in your browser',
      body: (
        <>
          <p>These stay on your device; the app reads them and does not send them to us.</p>
          <ul>
            <li>Your light/dark theme choice and reading text size.</li>
            <li>
              “Continue reading”: the last few articles you opened on this device, kept per account
              so people sharing a computer do not see each other’s list.
            </li>
            <li>Whether you dismissed the topic suggestions on the home page.</li>
            <li>
              For reviewers: unsent review comments, kept only in the current browser tab and
              cleared when the review is submitted or the tab is closed.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: 'third-party',
      heading: 'Third parties',
      body: (
        <p>
          The app sets no advertising or third-party tracking cookies. Article images may be loaded
          from our image storage provider’s servers, which receive your browser’s request in the
          normal way. <P>Cookies set by hosting providers, if any, to be confirmed</P>.
        </p>
      ),
    },
    {
      id: 'control',
      heading: 'Your control',
      body: (
        <p>
          You can delete cookies and site data in your browser settings. Removing{' '}
          <code>ccc_session</code> signs you out; the rest of the site keeps working without the
          others.
        </p>
      ),
    },
  ],
};

// ---------------------------------------------------------------------------
// Contact
// ---------------------------------------------------------------------------

const contact: PolicyDocument = {
  slug: 'contact',
  title: 'Contact and Report an Issue',
  shortTitle: 'Contact',
  summary:
    'Where to report content, problems with your account, security issues or privacy requests.',
  legal: false,
  sections: [
    {
      id: 'content',
      heading: 'Report an article or comment',
      body: (
        <p>
          Use the <strong>Report</strong> option on the article or comment. Reports go straight to
          the administrators.
        </p>
      ),
    },
    {
      id: 'removal',
      heading: 'Remove your own published article',
      body: (
        <p>
          Sign in, open <Link to="/dashboard/articles">My articles</Link> and choose{' '}
          <strong>Request removal</strong> on the published article. An administrator reviews each
          request.
        </p>
      ),
    },
    {
      id: 'account',
      heading: 'Account and general questions',
      body: <p>{contactLine}</p>,
    },
    {
      id: 'privacy',
      heading: 'Privacy requests',
      body: (
        <p>
          Access, correction or closing your account: <P>{X.privacyContact}</P>. See the{' '}
          <Link to="/privacy-policy">Privacy Policy</Link>.
        </p>
      ),
    },
    {
      id: 'copyright',
      heading: 'Copyright',
      body: (
        <p>
          <P>{X.copyrightContact}</P> — see the <Link to="/copyright-policy">Copyright Policy</Link>{' '}
          for what to include.
        </p>
      ),
    },
    {
      id: 'security',
      heading: 'Security issues',
      body: (
        <p>
          If you find a vulnerability, report it privately to{' '}
          <P>security contact to be confirmed</P> and do not test it against other people’s accounts
          or data.
        </p>
      ),
    },
  ],
};

export const POLICIES: Record<PolicySlug, PolicyDocument> = {
  'privacy-policy': privacy,
  'terms-of-service': terms,
  'community-guidelines': guidelines,
  'content-policy': content,
  'copyright-policy': copyright,
  'cookie-policy': cookies,
  contact,
};

/** Display order for the footer and the policies index. */
export const POLICY_ORDER: readonly PolicySlug[] = [
  'privacy-policy',
  'terms-of-service',
  'community-guidelines',
  'content-policy',
  'copyright-policy',
  'cookie-policy',
  'contact',
];
