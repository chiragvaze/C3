/** The images in a rendered article body, in document order. */
export function bodyImages(body: HTMLElement | null): HTMLImageElement[] {
  return body ? [...body.querySelectorAll<HTMLImageElement>('.prose-editor img')] : [];
}
