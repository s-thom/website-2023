import type { PageObjectResponse } from "@notionhq/client";
import { normalizeTitle } from "../../src/lib/headings.ts";
import { ROUTE_OVERRIDES } from "./config.ts";
import { fileSourceKey, fileSourceUrl } from "./convert/blocks.ts";
import { stringifyBody } from "./convert/mdx.ts";
import {
  richTextToPhrasing,
  richTextToPlainText,
} from "./convert/rich-text.ts";
import type { EntryInfo, EntryStatus } from "./types.ts";

type Property = PageObjectResponse["properties"][string];
type PropertyOf<T extends Property["type"]> = Extract<Property, { type: T }>;

function property<T extends Property["type"]>(
  page: PageObjectResponse,
  name: string,
  type: T,
): PropertyOf<T> | undefined {
  const value = page.properties[name] as Property | undefined;
  return value?.type === type ? (value as PropertyOf<T>) : undefined;
}

function titleOf(page: PageObjectResponse): string {
  const title = Object.values(page.properties).find(
    (value): value is PropertyOf<"title"> => value.type === "title",
  );
  return title ? richTextToPlainText(title.title) : "";
}

function text(page: PageObjectResponse, name: string): string | null {
  const value = property(page, name, "rich_text");
  const plain = value ? richTextToPlainText(value.rich_text).trim() : "";
  return plain || null;
}

function select(page: PageObjectResponse, name: string): string | null {
  return property(page, name, "select")?.select?.name ?? null;
}

function date(page: PageObjectResponse, name: string): string | null {
  return property(page, name, "date")?.date?.start ?? null;
}

function richTextToMarkdown(
  richText: PropertyOf<"rich_text">["rich_text"],
): string {
  const children = richTextToPhrasing(richText, {
    resolveHref: (href) => href,
    resolvePage: (pageId) =>
      `https://www.notion.so/${pageId.replace(/-/g, "")}`,
    warn: () => undefined,
  });
  return children.length > 0
    ? stringifyBody([{ type: "paragraph", children }]).trim()
    : "";
}

function cleanSlug(slug: string): string {
  return slug.replace(/^\/+|\/+$/g, "");
}

function coverOf(page: PageObjectResponse): EntryInfo["cover"] {
  if (!page.cover) {
    return undefined;
  }
  return {
    mapKey: "cover",
    fileBase: "cover",
    url: fileSourceUrl(page.cover),
    key: fileSourceKey(page.cover),
  };
}

export function pageStatus(page: PageObjectResponse): EntryStatus | null {
  switch (property(page, "Status", "status")?.status?.name) {
    case "Listed":
      return "listed";
    case "Unlisted":
      return "unlisted";
    case "Review":
    case "Draft":
      return "draft";
    default:
      return null;
  }
}

export function isPageEntry(page: PageObjectResponse): boolean {
  return select(page, "Type") !== null && pageStatus(page) !== null;
}

export function pageSlug(page: PageObjectResponse): string {
  if (page.id in ROUTE_OVERRIDES) {
    return ROUTE_OVERRIDES[page.id];
  }
  return cleanSlug(text(page, "Slug") ?? "") || normalizeTitle(titleOf(page));
}

export function pageRoute(page: PageObjectResponse): string {
  const slug = pageSlug(page);
  return select(page, "Type") === "blog" ? `/blog/${slug}` : `/${slug}`;
}

export function pageEntry(page: PageObjectResponse): EntryInfo {
  const status = pageStatus(page)!;
  const isBlog = select(page, "Type") === "blog";
  const slug = pageSlug(page);
  const title = titleOf(page);
  const coverSource = property(page, "Cover Source", "rich_text");

  return {
    notionId: page.id,
    title,
    collection: isBlog ? "blog" : "pages",
    slug,
    route: pageRoute(page),
    draft: status === "draft",
    lastEdited: page.last_edited_time,
    cover: coverOf(page),
    frontmatter: {
      title,
      slug,
      status,
      published: date(page, "Published"),
      edited: date(page, "Edited"),
      created: page.created_time,
      tags:
        property(page, "Tags", "multi_select")?.multi_select.map(
          (option) => option.name,
        ) ?? [],
      theme: select(page, "Theme"),
      themeColor: text(page, "Theme Color"),
      coverSource: coverSource
        ? richTextToMarkdown(coverSource.rich_text) || null
        : null,
      stickers: select(page, "Page View Stickers"),
      notionId: page.id,
      notionLastEdited: page.last_edited_time,
    },
  };
}

export function projectEntry(page: PageObjectResponse): EntryInfo {
  const title = titleOf(page);
  const slug = normalizeTitle(title);

  return {
    notionId: page.id,
    title,
    collection: "projects",
    slug,
    route: null,
    draft: property(page, "Visibility", "checkbox")?.checkbox !== true,
    lastEdited: page.last_edited_time,
    cover: coverOf(page),
    frontmatter: {
      title,
      slug,
      status: property(page, "Status", "status")?.status?.name ?? null,
      sorting: property(page, "Sorting", "number")?.number ?? null,
      github: text(page, "GitHub"),
      url: property(page, "URL", "url")?.url ?? null,
      created: page.created_time,
      notionId: page.id,
      notionLastEdited: page.last_edited_time,
    },
  };
}
