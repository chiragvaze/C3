import { useEffect, useMemo, useState } from 'react';
import * as articleApi from './article.api';
import type { ArticleVersion } from './article.types';
import { countChanges, diffBlocks, extractBlocks, type DiffRow } from './diffBlocks';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; versions: ArticleVersion[] }
  | { status: 'error'; message: string };

/**
 * Side-by-side version comparison (docs/PRD.md §18).
 *
 * Reads the documented `GET /api/articles/:id/versions`, which the server
 * opens to the author, the assigned reviewer and administrators. Comparison is
 * computed here because no comparison endpoint is documented; the stored
 * versions remain the record.
 */
export function VersionComparison({ articleId }: { articleId: string }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [olderId, setOlderId] = useState('');
  const [newerId, setNewerId] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    articleApi
      .fetchVersions(articleId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        // The API returns newest first.
        const [newest, previous] = result.versions;
        setNewerId(newest?.id ?? '');
        setOlderId(previous?.id ?? newest?.id ?? '');
        setState({ status: 'ready', versions: result.versions });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError
              ? error.message
              : 'Could not load this article’s version history.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [articleId]);

  const versions = state.status === 'ready' ? state.versions : [];
  const older = versions.find((version) => version.id === olderId) ?? null;
  const newer = versions.find((version) => version.id === newerId) ?? null;

  const rows = useMemo<DiffRow[]>(() => {
    if (!older || !newer) return [];
    return diffBlocks(extractBlocks(older.content), extractBlocks(newer.content));
  }, [older, newer]);

  const changes = useMemo(() => countChanges(rows), [rows]);

  if (state.status === 'loading') {
    return (
      <p className="text-sm text-slate-500" role="status">
        Loading version history…
      </p>
    );
  }

  if (state.status === 'error') {
    return <Alert tone="error">{state.message}</Alert>;
  }

  if (versions.length < 2) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">
        There is only one version of this article so far, so there is nothing to compare yet.
      </div>
    );
  }

  return (
    <section className="space-y-4" aria-labelledby="version-comparison">
      <h2 id="version-comparison" className="text-lg font-semibold tracking-tight">
        Compare versions
      </h2>

      <div className="flex flex-wrap items-end gap-4">
        <VersionSelect
          id="olderVersion"
          label="Older version"
          value={olderId}
          versions={versions}
          onChange={setOlderId}
        />
        <VersionSelect
          id="newerVersion"
          label="Newer version"
          value={newerId}
          versions={versions}
          onChange={setNewerId}
        />
        <p className="pb-2 text-xs text-slate-600">
          {changes.added} added · {changes.removed} removed
        </p>
      </div>

      {older && newer && older.id === newer.id && (
        <Alert tone="info">Choose two different versions to see what changed.</Alert>
      )}

      {older && newer && older.id !== newer.id && (
        <>
          <MetadataChanges older={older} newer={newer} />

          {rows.length === 0 ? (
            <p className="text-sm text-slate-600">Both versions are empty.</p>
          ) : (
            <ul className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 text-sm">
              {rows.map((row, index) => (
                <li key={`${row.kind}-${String(index)}`} className="grid grid-cols-2">
                  <DiffCell row={row} side="older" />
                  <DiffCell row={row} side="newer" />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function VersionSelect({
  id,
  label,
  value,
  versions,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  versions: ArticleVersion[];
  onChange: (id: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className="rounded-md border border-slate-300 px-3 py-2 text-sm"
      >
        {versions.map((version) => (
          <option key={version.id} value={version.id}>
            Version {version.versionNumber} · {new Date(version.createdAt).toLocaleDateString()}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Title, category and tags are versioned fields too (docs/DATABASE.md §4). */
function MetadataChanges({ older, newer }: { older: ArticleVersion; newer: ArticleVersion }) {
  const titleChanged = older.title !== newer.title;
  const categoryChanged = older.categoryId !== newer.categoryId;
  const tagsChanged = older.tagIds.join(',') !== newer.tagIds.join(',');

  if (!titleChanged && !categoryChanged && !tagsChanged) return null;

  return (
    <ul className="space-y-1 rounded-md bg-slate-50 p-3 text-xs text-slate-700">
      {titleChanged && (
        <li>
          Title changed from “{older.title}” to “{newer.title}”.
        </li>
      )}
      {categoryChanged && <li>The category changed.</li>}
      {tagsChanged && <li>The tags changed.</li>}
    </ul>
  );
}

function DiffCell({ row, side }: { row: DiffRow; side: 'older' | 'newer' }) {
  const showsContent =
    row.kind === 'unchanged' ||
    (row.kind === 'removed' && side === 'older') ||
    (row.kind === 'added' && side === 'newer');

  const tone =
    row.kind === 'unchanged'
      ? 'bg-white text-slate-700'
      : row.kind === 'added'
        ? 'bg-emerald-50 text-emerald-900'
        : 'bg-rose-50 text-rose-900';

  return (
    <div className={`px-3 py-2 ${showsContent ? tone : 'bg-slate-50'}`}>
      {showsContent && (
        <p className="whitespace-pre-line break-words">
          {row.kind !== 'unchanged' && (
            <span className="mr-1 font-semibold">{row.kind === 'added' ? '+' : '−'}</span>
          )}
          {row.block.text}
        </p>
      )}
    </div>
  );
}
