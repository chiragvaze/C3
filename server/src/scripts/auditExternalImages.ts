import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { ArticleModel } from '../modules/articles/article.model.js';
import { ArticleVersionModel } from '../modules/articles/articleVersion.model.js';
import type { TipTapNode } from '../modules/articles/tiptapContent.js';
import { MediaModel } from '../modules/media/media.model.js';
import { imageSources } from '../modules/media/media.service.js';

/**
 * Read-only report of articles whose current version shows images that are
 * not Core Coding Club uploads — typically hotlinked by pasting HTML before
 * the server refused external image URLs (docs/SECURITY.md §22.7).
 *
 * Run with `npm run media:audit-external` (source) or
 * `node dist/scripts/auditExternalImages.js` (build). It reads `articles`,
 * `article_versions` and `media` and writes nothing. For each affected
 * article it prints the id, status, slug and the external image hosts — never
 * full URLs, which can carry access tokens.
 *
 * What to do with the result is an editorial decision (docs/DEPLOYMENT.md
 * §5.3): such images keep displaying, and saving the article keeps them; to
 * replace one, upload a copy you have the right to use and swap it in.
 */
async function main(): Promise<void> {
  await connectDatabase();
  try {
    let affected = 0;
    const cursor = ArticleModel.find(
      { currentVersionId: { $ne: null } },
      { status: 1, slug: 1, currentVersionId: 1 },
    )
      .lean()
      .cursor();

    for await (const article of cursor) {
      const version = await ArticleVersionModel.findById(article.currentVersionId, { content: 1 })
        .lean()
        .exec();
      if (!version) continue;
      const sources = [...imageSources(version.content as TipTapNode)];
      if (sources.length === 0) continue;

      const known = new Set(
        (
          await MediaModel.find({ url: { $in: sources } }, { url: 1 })
            .lean()
            .exec()
        ).map((record) => record.url),
      );
      const external = sources.filter((src) => !known.has(src));
      if (external.length === 0) continue;

      affected += 1;
      const hosts = [
        ...new Set(
          external.map((src) => {
            try {
              return new URL(src).host;
            } catch {
              return '(invalid URL)';
            }
          }),
        ),
      ];
      console.info(
        `${String(article._id)}  ${article.status}  ${article.slug}  ${String(external.length)} external image(s): ${hosts.join(', ')}`,
      );
    }
    console.info(
      `${String(affected)} article(s) show images that are not Core Coding Club uploads.`,
    );
  } finally {
    await disconnectDatabase();
  }
}

main().catch((error: unknown) => {
  console.error(`Audit failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
