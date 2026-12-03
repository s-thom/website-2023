import type {
  BlockObjectResponse,
  RichTextItemResponse,
} from "@notionhq/client";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AssetRequest, BlockNode } from "../types.ts";
import { collectHeadings, convertBlocks, type BlockContext } from "./blocks.ts";
import { parseNotionLink } from "./links.ts";
import {
  bodyToPlainText,
  composeMdx,
  parseFrontmatter,
  stringifyBody,
} from "./mdx.ts";
import {
  richTextToPhrasing,
  richTextToPlainText,
  type RichTextContext,
} from "./rich-text.ts";

function text(
  content: string,
  annotations: Partial<RichTextItemResponse["annotations"]> = {},
  link?: string,
): RichTextItemResponse {
  return {
    type: "text",
    text: { content, link: link ? { url: link } : null },
    annotations: {
      bold: false,
      italic: false,
      strikethrough: false,
      underline: false,
      code: false,
      color: "default",
      ...annotations,
    },
    plain_text: content,
    href: link ?? null,
  };
}

function block(
  type: string,
  content: Record<string, unknown>,
  children: BlockNode[] = [],
  id = `00000000-0000-0000-0000-${String(++blockCounter).padStart(12, "0")}`,
): BlockNode {
  return {
    block: { id, type, [type]: content } as unknown as BlockObjectResponse,
    children,
  };
}
let blockCounter = 0;

const paragraph = (...richText: RichTextItemResponse[]) =>
  block("paragraph", { rich_text: richText, color: "default" });

function recordingContext() {
  const warnings: string[] = [];
  const errors: string[] = [];
  const assets: AssetRequest[] = [];
  const richTextContext: RichTextContext = {
    resolveHref: (href) => href,
    resolvePage: (id) => `/page-${id}`,
    warn: (message) => warnings.push(message),
  };
  const ctx: BlockContext = {
    richText: () => richTextContext,
    warn: (_, message) => warnings.push(message),
    error: (_, message) => errors.push(message),
    addAsset: (request) => {
      assets.push(request);
      return request.identifier ?? request.fileBase;
    },
  };
  return { ctx, richTextContext, warnings, errors, assets };
}

function render(nodes: BlockNode[]) {
  const recorder = recordingContext();
  const mdx = stringifyBody(convertBlocks(nodes, recorder.ctx));
  return { mdx, ...recorder };
}

describe("parseNotionLink", () => {
  it("parses relative page links with view parameters", () => {
    assert.deepEqual(
      parseNotionLink("/299cbae96d7380f8b20ce93d204dd691?v=16c0a789f10a4e64"),
      { pageId: "299cbae9-6d73-80f8-b20c-e93d204dd691", blockId: undefined },
    );
  });

  it("parses block fragments", () => {
    assert.deepEqual(
      parseNotionLink(
        "https://www.notion.so/ce5a824887884845a750c46e3b9a5130#facce3bdf6a843f0a668ebffc33cda3c",
      ),
      {
        pageId: "ce5a8248-8788-4845-a750-c46e3b9a5130",
        blockId: "facce3bd-f6a8-43f0-a668-ebffc33cda3c",
      },
    );
  });

  it("parses titled workspace URLs", () => {
    assert.equal(
      parseNotionLink(
        "https://www.notion.so/sthom/Privacy-ce5a824887884845a750c46e3b9a5130",
      )?.pageId,
      "ce5a8248-8788-4845-a750-c46e3b9a5130",
    );
  });

  it("ignores non-Notion and non-page links", () => {
    assert.equal(parseNotionLink("/posts/react-in-markdown"), undefined);
    assert.equal(parseNotionLink("https://www.notion.so/"), undefined);
    assert.equal(parseNotionLink("https://example.com/abc"), undefined);
    assert.equal(parseNotionLink("fly.io/"), undefined);
  });
});

describe("rich text", () => {
  it("merges adjacent formatting and keeps whitespace outside emphasis", () => {
    const { richTextContext } = recordingContext();
    const nodes = richTextToPhrasing(
      [
        text("bold ", { bold: true }),
        text("both", { bold: true, italic: true }),
        text(" plain"),
      ],
      richTextContext,
    );
    assert.equal(
      stringifyBody([{ type: "paragraph", children: nodes }]),
      "**bold** **_both_** plain\n",
    );
  });

  it("wraps links around formatted text", () => {
    const { richTextContext } = recordingContext();
    const nodes = richTextToPhrasing(
      [
        text("see ", {}, "https://a.example"),
        text("this", { code: true }, "https://a.example"),
      ],
      richTextContext,
    );
    assert.equal(
      stringifyBody([{ type: "paragraph", children: nodes }]),
      "[see `this`](https://a.example)\n",
    );
  });

  it("escapes MDX-significant characters", () => {
    const { richTextContext } = recordingContext();
    const nodes = richTextToPhrasing([text("a {b} <c> *d*")], richTextContext);
    const mdx = stringifyBody([{ type: "paragraph", children: nodes }]);
    assert.equal(bodyToPlainText(mdx), "a {b} <c> *d*");
  });

  it("warns about underline, colour and equations", () => {
    const { richTextContext, warnings } = recordingContext();
    const nodes = richTextToPhrasing(
      [
        text("u", { underline: true }),
        text("c", { color: "red" }),
        {
          type: "equation",
          equation: { expression: "x^2" },
          annotations: text("").annotations,
          plain_text: "x^2",
          href: null,
        },
      ],
      richTextContext,
    );
    assert.equal(
      stringifyBody([{ type: "paragraph", children: nodes }]),
      '<u>u</u><span class="color-red">c</span>\n',
    );
    assert.equal(warnings.length, 3);
  });

  it("resolves page mentions and drops user mentions", () => {
    const { richTextContext } = recordingContext();
    const items = [
      {
        type: "mention",
        mention: { type: "page", page: { id: "abc" } },
        annotations: text("").annotations,
        plain_text: "Other page",
        href: null,
      },
      {
        type: "mention",
        mention: { type: "user", user: { id: "u", object: "user" } },
        annotations: text("").annotations,
        plain_text: "@Someone",
        href: null,
      },
    ] as RichTextItemResponse[];
    const nodes = richTextToPhrasing(items, richTextContext);
    assert.equal(
      stringifyBody([{ type: "paragraph", children: nodes }]),
      "[Other page](/page-abc)\n",
    );
    assert.equal(richTextToPlainText(items), "Other page");
  });

  it("converts soft line breaks", () => {
    const { richTextContext } = recordingContext();
    const nodes = richTextToPhrasing([text("one\ntwo")], richTextContext);
    assert.equal(
      stringifyBody([{ type: "paragraph", children: nodes }]),
      "one\\\ntwo\n",
    );
  });
});

describe("blocks", () => {
  it("shifts headings down a level and groups lists", () => {
    const { mdx } = render([
      block("heading_1", {
        rich_text: [text("Title")],
        is_toggleable: false,
        color: "default",
      }),
      block(
        "bulleted_list_item",
        { rich_text: [text("a")], color: "default" },
        [
          block("numbered_list_item", {
            rich_text: [text("nested")],
            color: "default",
          }),
        ],
      ),
      block("bulleted_list_item", { rich_text: [text("b")], color: "default" }),
      block("to_do", {
        rich_text: [text("done")],
        checked: true,
        color: "default",
      }),
      block("to_do", {
        rich_text: [text("todo")],
        checked: false,
        color: "default",
      }),
    ]);
    assert.equal(
      mdx,
      "## Title\n\n- a\n  1. nested\n- b\n\n* [x] done\n* [ ] todo\n",
    );
  });

  it("emits overrides with plain props and errors on unknown components", () => {
    const shaderId = "11111111-2222-3333-4444-555555555555";
    const { mdx, errors } = render([
      block("code", {
        language: "plain text",
        caption: [],
        rich_text: [
          text(
            '#lang:override component=ProjectsCollection props={"status":"Complete"}',
          ),
        ],
      }),
      block(
        "code",
        {
          language: "plain text",
          caption: [],
          rich_text: [
            text(
              "#lang:override component=ShaderPlayground\n--- fragment\nvoid main() {}",
            ),
          ],
        },
        [],
        shaderId,
      ),
      block("code", {
        language: "plain text",
        caption: [],
        rich_text: [text("#lang:override component=StickerUnlock")],
      }),
    ]);
    assert.equal(
      mdx,
      `<ProjectsCollection status="Complete" />\n\n<ShaderPlayground id="${shaderId}" content={"--- fragment\\nvoid main() {}"} />\n`,
    );
    assert.deepEqual(errors, ['Unknown override component "StickerUnlock"']);
  });

  it("emits fenced code with mapped languages and meta", () => {
    const { mdx } = render([
      block("code", {
        language: "typescript",
        caption: [],
        rich_text: [text("const a = 1;")],
      }),
      block("code", {
        language: "plain text",
        caption: [],
        rich_text: [text("// lang:ts twoslash\nlet b = 2;")],
      }),
    ]);
    assert.equal(
      mdx,
      "```tsx\nconst a = 1;\n```\n\n```ts twoslash\nlet b = 2;\n```\n",
    );
  });

  it("emits figures, callouts, toggles and columns", () => {
    const imageId = "aaaaaaaa-0000-0000-0000-000000000001";
    const { mdx, assets } = render([
      block(
        "image",
        {
          type: "file",
          file: { url: "https://files.example/a.png?sig=1", expiry_time: "" },
          caption: [text("A "), text("caption", { italic: true })],
        },
        [],
        imageId,
      ),
      block(
        "callout",
        {
          rich_text: [text("Note")],
          icon: { type: "emoji", emoji: "💡" },
          color: "gray_background",
        },
        [paragraph(text("inside"))],
      ),
      block("toggle", { rich_text: [text('Say "hi"')], color: "default" }, [
        paragraph(text("hidden")),
      ]),
      block("column_list", {}, [
        block("column", {}, [paragraph(text("left"))]),
        block("column", {}, [paragraph(text("right"))]),
      ]),
    ]);
    assert.equal(
      mdx,
      [
        '<Figure src={img_aaaaaaaa_0000_0000_0000_000000000001} alt="A caption">',
        "  A _caption_",
        "</Figure>",
        "",
        '<Callout icon="💡" color="gray_background">',
        "  Note",
        "",
        "  inside",
        "</Callout>",
        "",
        '<Toggle summary={"Say \\"hi\\""}>',
        "  hidden",
        "</Toggle>",
        "",
        "<Columns>",
        "  <Column>",
        "    left",
        "  </Column>",
        "",
        "  <Column>",
        "    right",
        "  </Column>",
        "</Columns>",
        "",
      ].join("\n"),
    );
    assert.deepEqual(
      assets.map((asset) => asset.mapKey),
      [imageId],
    );
  });

  it("emits GFM tables with line breaks as br elements", () => {
    const { mdx } = render([
      block(
        "table",
        { table_width: 2, has_column_header: true, has_row_header: false },
        [
          block("table_row", { cells: [[text("A")], [text("B")]] }),
          block("table_row", { cells: [[text("1|2")], [text("x\ny")]] }),
        ],
      ),
    ]);
    assert.equal(
      mdx,
      "| A    | B        |\n| ---- | -------- |\n| 1\\|2 | x<br />y |\n",
    );
  });

  it("warns about unsupported features", () => {
    const { warnings } = render([
      block("heading_2", {
        rich_text: [text("T")],
        is_toggleable: true,
        color: "default",
      }),
      block("video", {
        type: "external",
        external: { url: "https://v" },
        caption: [],
      }),
      block("embed", { url: "https://e", caption: [] }),
      block("paragraph", { rich_text: [text("p")], color: "red" }),
    ]);
    assert.equal(warnings.length, 4);
  });

  it("collects heading anchors including nested headings", () => {
    const nested = block("heading_3", {
      rich_text: [text("Deep Dive!")],
      is_toggleable: false,
      color: "default",
    });
    const headings = collectHeadings(
      [block("toggle", { rich_text: [], color: "default" }, [nested])],
      (richText) => richTextToPlainText(richText).toLowerCase(),
    );
    assert.deepEqual(headings, { [nested.block.id]: "deep dive!" });
  });
});

describe("frontmatter", () => {
  it("round trips values", () => {
    const data = {
      title: 'A "quoted": title',
      tags: ["a", "b"],
      published: null,
      sorting: 3,
    };
    const source = composeMdx(data, ['import a from "./a.png";'], "Body\n");
    assert.equal(
      source,
      '---\ntitle: "A \\"quoted\\": title"\ntags: ["a","b"]\npublished: null\nsorting: 3\n---\n\nimport a from "./a.png";\n\nBody\n',
    );
    assert.deepEqual(parseFrontmatter(source).data, data);
  });
});
