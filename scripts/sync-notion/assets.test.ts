import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assetExtension } from "./assets.ts";

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(
    values.flatMap((value) =>
      typeof value === "string"
        ? Array.from(new TextEncoder().encode(value))
        : [value],
    ),
  );

describe("assetExtension", () => {
  it("trusts file contents over the Content-Type header", () => {
    assert.equal(
      assetExtension(
        bytes("RIFF", 0, 0, 0, 0, "WEBP"),
        "image/jpeg",
        "https://files.example/cover.jpg",
      ),
      "webp",
    );
    assert.equal(
      assetExtension(bytes(0x89, "PNG"), "image/jpeg", "https://f/x"),
      "png",
    );
    assert.equal(
      assetExtension(bytes(0, 0, 0, 0, "ftypavif"), null, "https://f/x"),
      "avif",
    );
  });

  it("falls back to the Content-Type header, then the URL", () => {
    assert.equal(
      assetExtension(bytes("<svg"), "image/svg+xml", "https://f/x"),
      "svg",
    );
    assert.equal(
      assetExtension(
        bytes("PK"),
        "application/octet-stream",
        "https://f/file.zip?x=1",
      ),
      "zip",
    );
  });
});
