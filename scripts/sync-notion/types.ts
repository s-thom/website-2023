import type { BlockObjectResponse } from "@notionhq/client";

export type CollectionName = "blog" | "pages" | "projects";
export type EntryStatus = "listed" | "unlisted" | "draft";

export interface BlockNode {
  block: BlockObjectResponse;
  children: BlockNode[];
}

export interface EntryInfo {
  notionId: string;
  title: string;
  collection: CollectionName;
  slug: string;
  route: string | null;
  draft: boolean;
  lastEdited: string;
  frontmatter: Record<string, unknown>;
  cover: AssetRequest | undefined;
}

export interface AssetRequest {
  mapKey: string;
  fileBase: string;
  url: string;
  key: string;
  identifier?: string;
  asUrl?: boolean;
}

export interface AssetRecord {
  key: string;
  file: string;
}

export type AssetMap = Record<string, AssetRecord>;

export interface LinkRecord {
  headings: Record<string, string>;
  targets: string[];
}

export interface Diagnostic {
  entry: string;
  blockId?: string;
  message: string;
}

export interface Diagnostics {
  warn(entry: string, blockId: string | undefined, message: string): void;
  error(entry: string, blockId: string | undefined, message: string): void;
}
