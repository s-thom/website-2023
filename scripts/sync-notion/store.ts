import { glob, mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { DRAFTS_DIR } from "./config.ts";
import { parseFrontmatter } from "./convert/mdx.ts";
import { dirExists, fileExists, moveFiles, removeFiles } from "./fs.ts";
import type { AssetMap, CollectionName, LinkRecord } from "./types.ts";

export const COLLECTIONS: CollectionName[] = ["blog", "pages", "projects"];

export interface ExistingEntry {
  notionId: string;
  collection: CollectionName;
  draft: boolean;
  dir: string;
  slug: string;
  title: string;
  status: string | null;
  route: string | null;
  lastEdited: string;
  body: string;
  assets: AssetMap;
  links: LinkRecord;
}

export function collectionDir(
  root: string,
  collection: CollectionName,
  draft: boolean,
): string {
  return draft ? join(root, DRAFTS_DIR, collection) : join(root, collection);
}

export function entryDir(
  root: string,
  entry: { collection: CollectionName; draft: boolean; slug: string },
): string {
  return join(collectionDir(root, entry.collection, entry.draft), entry.slug);
}

export function routeFor(
  collection: CollectionName,
  slug: string,
): string | null {
  switch (collection) {
    case "blog":
      return `/blog/${slug}`;
    case "pages":
      return `/${slug}`;
    case "projects":
      return null;
  }
}

async function readJson<T>(path: string, fallback: T): Promise<T> {
  return (await fileExists(path))
    ? (JSON.parse(await readFile(path, "utf-8")) as T)
    : fallback;
}

export async function scanExisting(
  root: string,
): Promise<Map<string, ExistingEntry>> {
  const entries = new Map<string, ExistingEntry>();
  for (const draft of [false, true]) {
    for (const collection of COLLECTIONS) {
      const base = collectionDir(root, collection, draft);
      if (!(await dirExists(base))) {
        continue;
      }
      for await (const file of glob("**/index.mdx", { cwd: base })) {
        const dir = join(base, dirname(file));
        const { data, body } = parseFrontmatter(
          await readFile(join(base, file), "utf-8"),
        );
        const slug = String(data.slug);
        const notionId = String(data.notionId);
        entries.set(notionId, {
          notionId,
          collection,
          draft,
          dir,
          slug,
          title: String(data.title),
          status: (data.status as string | null) ?? null,
          route: routeFor(collection, slug),
          lastEdited: String(data.notionLastEdited),
          body,
          assets: await readJson<AssetMap>(join(dir, "_assets.json"), {}),
          links: await readJson<LinkRecord>(join(dir, "_links.json"), {
            headings: {},
            targets: [],
          }),
        });
      }
    }
  }
  return entries;
}

export async function commitFull(
  root: string,
  stageRoot: string,
  includeDrafts: boolean,
): Promise<void> {
  const owned = COLLECTIONS.flatMap((collection) =>
    includeDrafts
      ? [
          [collection, false],
          [collection, true],
        ]
      : [[collection, false]],
  ) as [CollectionName, boolean][];
  const backupRoot = join(
    stageRoot,
    "..",
    `${stageRoot.split("/").at(-1)}-backup`,
  );

  const moved: [string, string][] = [];
  try {
    for (const [collection, draft] of owned) {
      const live = collectionDir(root, collection, draft);
      const staged = collectionDir(stageRoot, collection, draft);
      const backup = collectionDir(backupRoot, collection, draft);
      await mkdir(staged, { recursive: true });
      if (await dirExists(live)) {
        await mkdir(dirname(backup), { recursive: true });
        await rename(live, backup);
        moved.push([backup, live]);
      }
      await mkdir(dirname(live), { recursive: true });
      await rename(staged, live);
      moved.push([live, staged]);
    }
  } catch (err) {
    for (const [from, to] of moved.reverse()) {
      await rename(from, to).catch(() => undefined);
    }
    throw err;
  }
  await rm(backupRoot, { recursive: true, force: true });
}

export async function commitEntry(
  root: string,
  stagedDir: string,
  target: string,
  previousDir: string | undefined,
): Promise<void> {
  if (previousDir) {
    await removeFiles(previousDir, root);
  }
  await moveFiles(stagedDir, target);
}

export async function removeEntry(root: string, dir: string): Promise<void> {
  await removeFiles(dir, root);
}
