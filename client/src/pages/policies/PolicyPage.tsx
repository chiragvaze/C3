import { Link } from 'react-router-dom';
import { Alert } from '../../components/ui/Alert';
import { PageHeader } from '../../components/ui/PageHeader';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { POLICIES, POLICY_ORDER, type PolicySlug } from './policies';
import { Placeholder } from './Placeholder';
import { PLACEHOLDERS, POLICIES_LAST_UPDATED } from './policyFacts';

/**
 * A public policy page (no sign-in needed): title, dates, the legal-review
 * notice for legal documents, an in-page table of contents, the sections,
 * and links to the other policies. One layout for all of them, so every
 * policy reads the same way on a phone and on a desktop.
 */
export function PolicyPage({ slug }: { slug: PolicySlug }) {
  const policy = POLICIES[slug];
  useDocumentTitle(policy.title);

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader eyebrow="Policies" title={policy.title} description={policy.summary} />

      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
        <div className="flex gap-1.5">
          <dt className="font-medium text-ink">Last updated:</dt>
          <dd>{POLICIES_LAST_UPDATED}</dd>
        </div>
        {policy.legal && (
          <div className="flex gap-1.5">
            <dt className="font-medium text-ink">Effective:</dt>
            <dd>
              <Placeholder>{PLACEHOLDERS.effectiveDate}</Placeholder>
            </dd>
          </div>
        )}
      </dl>

      {policy.legal && (
        <Alert tone="warning">
          <strong>Draft — requires legal review before adoption.</strong> This document describes
          how the platform currently works, but it is not legal advice and does not claim compliance
          with any particular law. Highlighted items in [brackets] must be confirmed.
        </Alert>
      )}

      <nav
        aria-labelledby="policy-contents"
        className="rounded-xl border border-line bg-surface p-4"
      >
        <h2
          id="policy-contents"
          className="font-mono text-[0.6875rem] font-medium tracking-[0.14em] text-faint uppercase"
        >
          On this page
        </h2>
        <ol className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
          {policy.sections.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="text-muted underline-offset-2 hover:text-ink hover:underline"
              >
                {section.heading}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <article className="policy-prose">
        {policy.sections.map((section) => (
          <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`}>
            <h2 id={`${section.id}-heading`}>{section.heading}</h2>
            {section.body}
          </section>
        ))}
      </article>

      <nav aria-label="Other policies" className="border-t border-line pt-6">
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {POLICY_ORDER.filter((other) => other !== slug).map((other) => (
            <li key={other}>
              <Link
                to={`/${other}`}
                className="text-muted underline-offset-2 hover:text-ink hover:underline"
              >
                {POLICIES[other].title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/** `/policies` — every policy in one place. */
export function PoliciesIndexPage() {
  useDocumentTitle('Policies');

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader
        eyebrow="Policies"
        title="Policies and legal information"
        description="How Core Coding Club works, what we expect from members, and how we handle your information."
      />
      <ul className="grid gap-3 sm:grid-cols-2">
        {POLICY_ORDER.map((slug) => (
          <li key={slug}>
            <Link
              to={`/${slug}`}
              className="block h-full rounded-xl border border-line bg-surface p-4 shadow-card transition-colors hover:border-accent/40"
            >
              <span className="block font-semibold text-ink">{POLICIES[slug].title}</span>
              <span className="mt-1 block text-sm text-muted">{POLICIES[slug].summary}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
