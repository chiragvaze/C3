import type { Category } from '../articles/article.types';
import { selectClass } from '../../components/ui/buttonStyles';

/** `?category=<slug>` (docs/API.md §15, Phase 9 decision BD-6). */
interface CategoryFilterProps {
  categories: Category[];
  value: string;
  onChange: (slug: string) => void;
}

export function CategoryFilter({ categories, value, onChange }: CategoryFilterProps) {
  return (
    <div>
      <label htmlFor="discovery-category" className="sr-only">
        Category
      </label>
      <select
        id="discovery-category"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={selectClass()}
      >
        <option value="">All categories</option>
        {categories.map((category) => (
          <option key={category.id} value={category.slug}>
            {category.name}
          </option>
        ))}
      </select>
    </div>
  );
}
