const NOTION_HOSTS = new Set(["notion.so", "www.notion.so"]);
const PAGE_PATH = /^\/(?:[^/]+\/)?(?:[^/]*-)?([0-9a-f]{32})$/i;
const HEX_ID = /^[0-9a-f]{32}$/i;

export function toUuid(id: string): string {
  const hex = id.replace(/-/g, "").toLowerCase();
  if (!HEX_ID.test(hex)) {
    throw new Error(`${id} is not a Notion ID`);
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface NotionLinkTarget {
  pageId: string;
  blockId?: string;
}

export function parseNotionLink(href: string): NotionLinkTarget | undefined {
  let url: URL;
  try {
    url = new URL(
      href,
      href.startsWith("/") ? "https://www.notion.so" : undefined,
    );
  } catch {
    return undefined;
  }

  if (!NOTION_HOSTS.has(url.hostname)) {
    return undefined;
  }

  const match = PAGE_PATH.exec(url.pathname);
  if (!match) {
    return undefined;
  }

  const hash = url.hash.replace(/^#/, "").replace(/-/g, "");
  return {
    pageId: toUuid(match[1]),
    blockId: HEX_ID.test(hash) ? toUuid(hash) : undefined,
  };
}
