import { EXPLORE_SORTS, SORT_LABELS, type ExploreSort } from './discovery.types';
import { selectClass } from '../../components/ui/buttonStyles';

/** `?sort=latest|popular|discussed` (docs/API.md §15). Trending is its own page. */
interface SortSelectProps {
  value: ExploreSort;
  onChange: (value: ExploreSort) => void;
}

export function SortSelect({ value, onChange }: SortSelectProps) {
  return (
    <div>
      <label htmlFor="discovery-sort" className="sr-only">
        Sort
      </label>
      <select
        id="discovery-sort"
        value={value}
        onChange={(event) => {
          onChange(event.target.value as ExploreSort);
        }}
        className={selectClass()}
      >
        {EXPLORE_SORTS.map((sort) => (
          <option key={sort} value={sort}>
            {SORT_LABELS[sort]}
          </option>
        ))}
      </select>
    </div>
  );
}
