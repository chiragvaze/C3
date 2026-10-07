/** "1 comment", "3 comments" — a count with its noun, pluralised correctly. */
export function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}
