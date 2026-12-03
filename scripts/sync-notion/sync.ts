import type { RichTextItemResponse } from "@notionhq/client";
import { toString } from "mdast-util-to-string";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { normalizeTitle } from "../../src/lib/headings.ts";
import { importStatements, resolveAssets } from "./assets.ts";
import {
  CONTENT_DIR,
  PAGES_DATABASE_ID,
  PROJECTS_DATABASE_ID,
  RELATED_POSTS_FILE,
  ROOT_PAGE_ID,
  STAGING_DIR,
  UNLISTED_PATHS_FILE,
} from "./config.ts";
import {
  collectHeadings,
  collectRichText,
  convertBlocks,
  type BlockContext,
} from "./convert/blocks.ts";
import { parseNotionLink, type NotionLinkTarget } from "./convert/links.ts";
import { bodyToPlainText, composeMdx, stringifyBody } from "./convert/mdx.ts";
import { richTextToPhrasing } from "./convert/rich-text.ts";
import { isPageEntry, pageEntry, pageStatus, projectEntry } from "./entries.ts";
import { copyFiles, fileExists, writeFileAtomic } from "./fs.ts";
import type { NotionSource } from "./notion.ts";
import { computeRelatedPosts } from "./related-posts.ts";
import {
  DiagnosticCollector,
  type EntryChange,
  type SyncReport,
} from "./report.ts";
import {
  commitEntry,
  commitFull,
  entryDir,
  removeEntry,
  scanExisting,
  type ExistingEntry,
} from "./store.ts";
import type {
  AssetRequest,
  BlockNode,
  EntryInfo,
  LinkRecord,
} from "./types.ts";

export interface SyncOptions {
  root: string;
  drafts: boolean;
  force: boolean;
  page?: string;
  log?: (message: string) => void;
}

export class SyncError extends Error {
  readonly diagnostics: DiagnosticCollector;

  constructor(message: string, diagnostics: DiagnosticCollector) {
    super(message);
    this.diagnostics = diagnostics;
  }
}

interface RouteInfo {
  route: string;
  draft: boolean;
  title: string;
}

interface Converted {
  info: EntryInfo;
  body: string;
  assets: AssetRequest[];
  links: LinkRecord;
}

interface FinalEntry {
  notionId: string;
  collection: EntryInfo["collection"];
  route: string | null;
  status: unknown;
  body: string;
}

function label(entry: {
  collection: string;
  slug: string;
  draft: boolean;
}): string {
  return `${entry.draft ? ".drafts/" : ""}${entry.collection}/${entry.slug}`;
}

function anchorFor(richText: RichTextItemResponse[]): string {
  const phrasing = richTextToPhrasing(richText, {
    resolveHref: (href) => href,
    resolvePage: () => "",
    warn: () => undefined,
  });
  return normalizeTitle(toString({ type: "paragraph", children: phrasing }));
}

function linkTargets(tree: BlockNode[]): NotionLinkTarget[] {
  return collectRichText(tree).flatMap<NotionLinkTarget>((item) => {
    if (item.type === "mention" && item.mention.type === "page") {
      return [{ pageId: item.mention.page.id }];
    }
    const href = item.type === "text" ? item.text.link?.url : item.href;
    const target = href ? parseNotionLink(href) : undefined;
    return target ? [target] : [];
  });
}

function sameLocation(info: EntryInfo, existing: ExistingEntry): boolean {
  return (
    existing.collection === info.collection &&
    existing.draft === info.draft &&
    existing.slug === info.slug
  );
}

export async function sync(
  notion: NotionSource,
  options: SyncOptions,
): Promise<SyncReport> {
  const log = options.log ?? (() => undefined);
  const contentRoot = join(options.root, CONTENT_DIR);
  const diagnostics = new DiagnosticCollector();

  log("Querying Notion databases");
  const [pageRows, projectRows] = await Promise.all([
    notion.queryDatabase(PAGES_DATABASE_ID),
    notion.queryDatabase(PROJECTS_DATABASE_ID),
  ]);
  const pageInfos = pageRows.filter(isPageEntry).map(pageEntry);
  const allInfos = [...pageInfos, ...projectRows.map(projectEntry)];

  const routes = new Map<string, RouteInfo>([
    [ROOT_PAGE_ID, { route: "/", draft: false, title: "Home" }],
  ]);
  for (const row of pageRows.filter(isPageEntry)) {
    const info = pageInfos.find((candidate) => candidate.notionId === row.id)!;
    routes.set(row.id, {
      route: info.route!,
      draft: pageStatus(row) === "draft",
      title: info.title,
    });
  }

  let selected: EntryInfo[];
  if (options.page) {
    selected = allInfos.filter((info) => info.notionId === options.page);
    if (selected.length === 0) {
      throw new Error(
        `Page ${options.page} is not in the pages or projects databases`,
      );
    }
  } else {
    selected = allInfos.filter((info) => options.drafts || !info.draft);
  }
  selected = selected.filter((info) => {
    if (info.route === "/") {
      diagnostics.warn(
        label(info),
        undefined,
        "Root page skipped; index.astro owns /",
      );
      return false;
    }
    return true;
  });

  const existing = await scanExisting(contentRoot);

  const occupied = new Map<string, string>();
  const claim = (info: {
    notionId: string;
    collection: string;
    slug: string;
    route: string | null;
    draft: boolean;
  }) => {
    const key = info.route ?? `projects:${info.slug}`;
    const owner = occupied.get(key);
    if (owner && owner !== info.notionId) {
      diagnostics.error(
        label(info),
        undefined,
        `Slug collides with ${owner} (${key})`,
      );
    }
    occupied.set(key, info.notionId);
  };
  if (options.page) {
    for (const entry of existing.values()) {
      if (
        entry.notionId !== options.page &&
        entry.draft === selected[0]?.draft
      ) {
        claim(entry);
      }
    }
  }
  selected.forEach(claim);

  const trees = new Map<string, BlockNode[]>();
  const fetchTree = async (notionId: string) => {
    if (!trees.has(notionId)) {
      trees.set(notionId, await notion.getBlockTree(notionId));
    }
    return trees.get(notionId)!;
  };

  const needsConversion = new Set(
    selected
      .filter((info) => {
        const previous = existing.get(info.notionId);
        return (
          options.force ||
          options.page !== undefined ||
          !previous ||
          previous.lastEdited !== info.lastEdited ||
          !sameLocation(info, previous)
        );
      })
      .map((info) => info.notionId),
  );

  log(`Fetching ${needsConversion.size} changed entries`);
  await Promise.all([...needsConversion].map(fetchTree));

  const headings = new Map<string, Record<string, string>>();
  const headingsFor = async (notionId: string) => {
    if (!headings.has(notionId)) {
      const tree = trees.get(notionId);
      const previous = existing.get(notionId);
      headings.set(
        notionId,
        tree
          ? collectHeadings(tree, anchorFor)
          : previous &&
              previous.lastEdited ===
                pageRows.find((row) => row.id === notionId)?.last_edited_time
            ? previous.links.headings
            : collectHeadings(await fetchTree(notionId), anchorFor),
      );
    }
    return headings.get(notionId)!;
  };

  if (!options.page) {
    const stale = await Promise.all(
      selected
        .filter((info) => !needsConversion.has(info.notionId))
        .map(async (info) => {
          const previous = existing.get(info.notionId)!;
          for (const target of previous.links.targets) {
            const before = existing.get(target);
            const after = routes.get(target);
            if (
              before?.route !== after?.route ||
              before?.draft !== after?.draft ||
              JSON.stringify(before?.links.headings ?? {}) !==
                JSON.stringify(after ? await headingsFor(target) : {})
            ) {
              return info.notionId;
            }
          }
          return undefined;
        }),
    );
    const dependents = stale.filter((id) => id !== undefined);
    if (dependents.length > 0) {
      log(`Refreshing ${dependents.length} entries whose links changed`);
      dependents.forEach((id) => needsConversion.add(id));
      await Promise.all(dependents.map(fetchTree));
    }
  }

  for (const notionId of needsConversion) {
    for (const target of linkTargets(trees.get(notionId)!)) {
      if (target.blockId && routes.has(target.pageId)) {
        await headingsFor(target.pageId);
      }
    }
  }

  const converted: Converted[] = [];
  for (const info of selected) {
    if (!needsConversion.has(info.notionId)) {
      continue;
    }
    const entryLabel = label(info);
    const assets: AssetRequest[] = info.cover ? [info.cover] : [];
    const targets = new Set<string>();

    const resolveTarget = (
      target: NotionLinkTarget,
      blockId: string,
      fallback: string,
    ) => {
      targets.add(target.pageId);
      const destination = routes.get(target.pageId);
      if (!destination) {
        diagnostics.error(
          entryLabel,
          blockId,
          `Link to unknown page ${target.pageId}`,
        );
        return fallback;
      }
      if (destination.draft && !info.draft) {
        diagnostics.error(
          entryLabel,
          blockId,
          `Link to draft page "${destination.title}"`,
        );
        return fallback;
      }
      if (!target.blockId) {
        return destination.route;
      }
      const anchor = headings.get(target.pageId)?.[target.blockId];
      if (anchor === undefined) {
        diagnostics.error(
          entryLabel,
          blockId,
          `Link to block ${target.blockId} in "${destination.title}", which is not a heading`,
        );
        return fallback;
      }
      return `${destination.route}#${anchor}`;
    };

    const ctx: BlockContext = {
      richText: (blockId) => ({
        resolveHref: (href) => {
          const target = parseNotionLink(href);
          return target ? resolveTarget(target, blockId, href) : href;
        },
        resolvePage: (pageId) =>
          resolveTarget(
            { pageId },
            blockId,
            `https://www.notion.so/${pageId.replace(/-/g, "")}`,
          ),
        warn: (message) => {
          diagnostics.warn(entryLabel, blockId, message);
        },
      }),
      warn: (blockId, message) => {
        diagnostics.warn(entryLabel, blockId, message);
      },
      error: (blockId, message) => {
        diagnostics.error(entryLabel, blockId, message);
      },
      addAsset: (request) => {
        assets.push(request);
        return request.identifier!;
      },
    };

    const tree = trees.get(info.notionId)!;
    const body = stringifyBody(convertBlocks(tree, ctx));
    converted.push({
      info,
      body,
      assets,
      links: {
        headings: await headingsFor(info.notionId),
        targets: [...targets].sort(),
      },
    });
  }

  if (diagnostics.errors.length > 0) {
    throw new SyncError(
      `Sync failed with ${diagnostics.errors.length} errors`,
      diagnostics,
    );
  }

  const stageRoot = join(options.root, STAGING_DIR, `stage-${Date.now()}`);
  await rm(stageRoot, { recursive: true, force: true });

  try {
    const bodies = new Map<string, string>();
    let downloaded = 0;
    for (const { info, body, assets, links } of converted) {
      const dir = entryDir(stageRoot, info);
      await mkdir(dir, { recursive: true });
      const previous = existing.get(info.notionId);
      const resolved = await resolveAssets(
        assets,
        previous ? { dir: previous.dir, map: previous.assets } : undefined,
        dir,
      );
      downloaded += resolved.downloaded;

      const frontmatter = { ...info.frontmatter };
      if (info.cover) {
        frontmatter.cover = `./${resolved.files.cover}`;
      }
      const ordered = Object.fromEntries(
        Object.entries(frontmatter).sort(([a], [b]) =>
          a === "title" ? -1 : b === "title" ? 1 : 0,
        ),
      );
      const bodyAssets = assets.filter((asset) => asset.mapKey !== "cover");
      const mdx = composeMdx(
        ordered,
        importStatements(bodyAssets, resolved.files),
        body,
      );
      await writeFile(join(dir, "index.mdx"), mdx);
      await writeFile(
        join(dir, "_assets.json"),
        `${JSON.stringify(resolved.map, null, 2)}\n`,
      );
      await writeFile(
        join(dir, "_links.json"),
        `${JSON.stringify(links, null, 2)}\n`,
      );
      bodies.set(info.notionId, body);
    }
    log(`Downloaded ${downloaded} assets`);

    if (!options.page) {
      for (const info of selected) {
        if (!needsConversion.has(info.notionId)) {
          await copyFiles(
            existing.get(info.notionId)!.dir,
            entryDir(stageRoot, info),
          );
        }
      }
    }

    const finalEntries: FinalEntry[] = options.page
      ? [
          ...[...existing.values()]
            .filter((entry) => !entry.draft && entry.notionId !== options.page)
            .map((entry) => ({ ...entry, status: entry.status })),
          ...selected
            .filter((info) => !info.draft)
            .map((info) => ({
              ...info,
              status: info.frontmatter.status,
              body: "",
            })),
        ]
      : selected
          .filter((info) => !info.draft)
          .map((info) => ({
            ...info,
            status: info.frontmatter.status,
            body: "",
          }));
    for (const entry of finalEntries) {
      entry.body =
        bodies.get(entry.notionId) ??
        existing.get(entry.notionId)?.body ??
        entry.body;
    }

    const unlistedPaths = finalEntries
      .filter((entry) => entry.status === "unlisted" && entry.route)
      .map((entry) => entry.route!)
      .sort();

    const isListedBlog = (entry: {
      collection: string;
      status: unknown;
      draft?: boolean;
    }) =>
      entry.collection === "blog" && entry.status === "listed" && !entry.draft;
    const listedBlogs = finalEntries.filter(isListedBlog);
    const previousListedBlogs = [...existing.values()].filter(isListedBlog);
    const relatedPostsPath = join(contentRoot, RELATED_POSTS_FILE);
    const blogsChanged =
      options.force ||
      !(await fileExists(relatedPostsPath)) ||
      converted.some(({ info }) =>
        isListedBlog({ ...info, status: info.frontmatter.status }),
      ) ||
      JSON.stringify(listedBlogs.map((entry) => entry.notionId).sort()) !==
        JSON.stringify(
          previousListedBlogs.map((entry) => entry.notionId).sort(),
        );

    let relatedPosts: string | undefined;
    if (blogsChanged) {
      log(`Computing related posts for ${listedBlogs.length} blog posts`);
      relatedPosts = `${JSON.stringify(
        await computeRelatedPosts(
          listedBlogs.map((entry) => ({
            id: entry.notionId,
            content: bodyToPlainText(entry.body),
          })),
        ),
        null,
        2,
      )}\n`;
    }

    if (options.page) {
      for (const info of selected) {
        await commitEntry(
          contentRoot,
          entryDir(stageRoot, info),
          entryDir(contentRoot, info),
          existing.get(info.notionId)?.dir,
        );
      }
    } else {
      await commitFull(contentRoot, stageRoot, options.drafts);
      if (!options.drafts) {
        for (const info of selected) {
          const previous = existing.get(info.notionId);
          if (previous?.draft) {
            await removeEntry(contentRoot, previous.dir);
          }
        }
      }
    }

    await writeFileAtomic(
      join(contentRoot, UNLISTED_PATHS_FILE),
      `${JSON.stringify(unlistedPaths, null, 2)}\n`,
    );
    if (relatedPosts) {
      await writeFileAtomic(relatedPostsPath, relatedPosts);
    }
  } finally {
    await rm(stageRoot, { recursive: true, force: true });
  }

  const change = (entry: {
    collection: string;
    slug: string;
    draft: boolean;
    title: string;
  }): EntryChange => ({
    label: label(entry),
    title: entry.title,
  });
  const selectedIds = new Set(selected.map((info) => info.notionId));
  const inScope = (entry: ExistingEntry) =>
    options.page ? false : options.drafts || !entry.draft;

  return {
    added: converted
      .filter(({ info }) => !existing.has(info.notionId))
      .map(({ info }) => change(info)),
    changed: converted
      .filter(({ info }) => existing.has(info.notionId))
      .map(({ info }) => change(info)),
    removed: [...existing.values()]
      .filter((entry) => inScope(entry) && !selectedIds.has(entry.notionId))
      .map(change),
    warnings: diagnostics.warnings,
  };
}
