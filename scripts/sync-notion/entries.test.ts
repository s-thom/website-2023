import type { PageObjectResponse } from "@notionhq/client";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPageEntry, pageStatus } from "./entries.ts";

function page(status: string): PageObjectResponse {
  return {
    id: "00000000-0000-0000-0000-000000000000",
    properties: {
      Type: { type: "select", select: { name: "blog" } },
      Status: { type: "status", status: { name: status } },
    },
  } as unknown as PageObjectResponse;
}

describe("page status", () => {
  it("maps Notion statuses to entry statuses", () => {
    assert.equal(pageStatus(page("Listed")), "listed");
    assert.equal(pageStatus(page("Unlisted")), "unlisted");
    assert.equal(pageStatus(page("Draft")), "draft");
    assert.equal(pageStatus(page("Review")), "draft");
  });

  it("excludes binned and unpublishable pages entirely", () => {
    assert.equal(isPageEntry(page("In the Bin")), false);
    assert.equal(isPageEntry(page("DO NOT PUBLISH")), false);
    assert.equal(isPageEntry(page("Draft")), true);
  });
});
