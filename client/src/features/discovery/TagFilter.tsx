import type { Tag } from '../articles/article.types';

/** `?tag=<slug>` (docs/API.md §15, Phase 9 decision BD-6). */
interface TagFilterProps {
  tags: Tag[];
  value: string;
  onChange: (slug: string) => void;
}

export function TagFilter({ tags, value, onChange }: TagFilterProps) {
  return (
    <div>
      <label htmlFor="discovery-tag" className="sr-only">
        Tag
      </label>
      <select
        id="discovery-tag"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className="rounded-md border border-slate-300 px-3 py-2 text-sm"
      >
        <option value="">All tags</option>
        {tags.map((tag) => (
          <option key={tag.id} value={tag.slug}>
            {tag.name}
          </option>
        ))}
      </select>
    </div>
  );
}
