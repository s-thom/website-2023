import type {
  BlockObjectResponse,
  RichTextItemResponse,
} from "@notionhq/client";
import type {
  BlockContent,
  Heading,
  List,
  ListItem,
  Paragraph,
  RootContent,
  TableRow,
} from "mdast";
import type { MdxJsxAttribute, MdxJsxFlowElement } from "mdast-util-mdx";
import { getCodeBlockContentInfo } from "../../../src/lib/shiki/index.ts";
import { OVERRIDE_COMPONENTS } from "../config.ts";
import type { AssetRequest, BlockNode } from "../types.ts";
import { richTextToPhrasing, type RichTextContext } from "./rich-text.ts";

export interface BlockContext {
  richText(blockId: string): RichTextContext;
  warn(blockId: string, message: string): void;
  error(blockId: string, message: string): void;
  addAsset(request: AssetRequest): string;
}

type FileSource =
  | { type: "file"; file: { url: string } }
  | { type: "external"; external: { url: string } }
  | { type: "custom_emoji"; custom_emoji: { url: string } };

export function fileSourceUrl(source: FileSource): string {
  switch (source.type) {
    case "file":
      return source.file.url;
    case "external":
      return source.external.url;
    case "custom_emoji":
      return source.custom_emoji.url;
  }
}

export function fileSourceKey(source: FileSource): string {
  if (source.type === "external") {
    return source.external.url;
  }
  const url = new URL(fileSourceUrl(source));
  return `${url.origin}${url.pathname}`;
}

function identifierFor(prefix: string, blockId: string): string {
  return `${prefix}_${blockId.replace(/-/g, "_")}`;
}

type AttributeValue = string | number | boolean | null | object;

function attribute(name: string, value: AttributeValue): MdxJsxAttribute {
  if (typeof value === "string" && /^[^"&{}<>\n\\]*$/.test(value)) {
    return { type: "mdxJsxAttribute", name, value };
  }
  return {
    type: "mdxJsxAttribute",
    name,
    value: {
      type: "mdxJsxAttributeValueExpression",
      value: JSON.stringify(value),
    },
  };
}

function expressionAttribute(
  name: string,
  expression: string,
): MdxJsxAttribute {
  return {
    type: "mdxJsxAttribute",
    name,
    value: { type: "mdxJsxAttributeValueExpression", value: expression },
  };
}

function jsxFlow(
  name: string,
  attributes: MdxJsxAttribute[],
  children: RootContent[] = [],
): MdxJsxFlowElement {
  return {
    type: "mdxJsxFlowElement",
    name,
    attributes,
    children: children as MdxJsxFlowElement["children"],
  };
}

function paragraph(
  richText: RichTextItemResponse[],
  blockId: string,
  ctx: BlockContext,
): Paragraph[] {
  const children = richTextToPhrasing(richText, ctx.richText(blockId));
  return children.length > 0 ? [{ type: "paragraph", children }] : [];
}

function warnColor(block: BlockObjectResponse, ctx: BlockContext) {
  const content = (block as Record<string, unknown>)[block.type] as
    { color?: string } | undefined;
  if (content?.color && content.color !== "default") {
    ctx.warn(block.id, `Block colour ${content.color} on ${block.type}`);
  }
}

const LIST_TYPES = new Set([
  "bulleted_list_item",
  "numbered_list_item",
  "to_do",
]);

function convertListItem(node: BlockNode, ctx: BlockContext): ListItem {
  const { block } = node;
  let richText: RichTextItemResponse[];
  let checked: boolean | null = null;
  switch (block.type) {
    case "bulleted_list_item":
      richText = block.bulleted_list_item.rich_text;
      break;
    case "numbered_list_item":
      richText = block.numbered_list_item.rich_text;
      break;
    case "to_do":
      richText = block.to_do.rich_text;
      checked = block.to_do.checked;
      break;
    default:
      throw new Error(`${block.type} is not a list item`);
  }
  warnColor(block, ctx);

  return {
    type: "listItem",
    spread: false,
    checked,
    children: [
      ...paragraph(richText, block.id, ctx),
      ...(convertBlocks(node.children, ctx) as BlockContent[]),
    ],
  };
}

function convertList(nodes: BlockNode[], ctx: BlockContext): List {
  const ordered = nodes[0].block.type === "numbered_list_item";
  return {
    type: "list",
    ordered,
    start: ordered ? 1 : null,
    spread: false,
    children: nodes.map((node) => convertListItem(node, ctx)),
  };
}

function convertHeading(
  node: BlockNode,
  depth: Heading["depth"],
  content: { rich_text: RichTextItemResponse[]; is_toggleable: boolean },
  ctx: BlockContext,
): RootContent[] {
  const { block } = node;
  warnColor(block, ctx);
  if (content.is_toggleable) {
    ctx.warn(block.id, "Toggleable heading rendered as a plain heading");
  }
  return [
    {
      type: "heading",
      depth,
      children: richTextToPhrasing(content.rich_text, ctx.richText(block.id)),
    },
    ...convertBlocks(node.children, ctx),
  ];
}

function convertCode(
  block: Extract<BlockObjectResponse, { type: "code" }>,
  ctx: BlockContext,
): RootContent[] {
  const content = block.code.rich_text.map((item) => item.plain_text).join("");
  const info = getCodeBlockContentInfo(content, block.code.language);

  if (info.type === "none") {
    return [];
  }

  if (info.type === "code") {
    return [
      {
        type: "code",
        lang: info.language,
        meta: info.meta ?? null,
        value: info.code,
      },
    ];
  }

  if (!OVERRIDE_COMPONENTS.has(info.component)) {
    ctx.error(block.id, `Unknown override component "${info.component}"`);
    return [];
  }

  const attributes = Object.entries(info.props ?? {}).map(([key, value]) =>
    attribute(key, value as AttributeValue),
  );
  if (info.component === "ShaderPlayground") {
    attributes.push(attribute("id", block.id));
  }
  if (info.content) {
    attributes.push(
      expressionAttribute("content", JSON.stringify(info.content)),
    );
  }
  return [jsxFlow(info.component, attributes)];
}

function convertTable(node: BlockNode, ctx: BlockContext): RootContent[] {
  const { block } = node;
  if (block.type !== "table") {
    return [];
  }
  if (block.table.has_row_header) {
    ctx.warn(block.id, "Table row headers are not supported");
  }
  if (!block.table.has_column_header) {
    ctx.warn(
      block.id,
      "Table without a column header uses its first row as the header",
    );
  }

  const rows = node.children.flatMap<TableRow>((child) => {
    if (child.block.type !== "table_row") {
      return [];
    }
    const rowId = child.block.id;
    return [
      {
        type: "tableRow",
        children: child.block.table_row.cells.map((cell) => ({
          type: "tableCell",
          children: richTextToPhrasing(cell, ctx.richText(rowId), {
            lineBreaks: "jsx",
          }),
        })),
      },
    ];
  });
  if (rows.length === 0) {
    return [];
  }

  return [
    {
      type: "table",
      align: Array<null>(block.table.table_width).fill(null),
      children: rows,
    },
  ];
}

function plainCaption(caption: RichTextItemResponse[]): string {
  return caption.map((item) => item.plain_text).join("");
}

function convertBlock(node: BlockNode, ctx: BlockContext): RootContent[] {
  const { block } = node;
  switch (block.type) {
    case "paragraph":
      warnColor(block, ctx);
      return [
        ...paragraph(block.paragraph.rich_text, block.id, ctx),
        ...convertBlocks(node.children, ctx),
      ];
    case "heading_1":
      return convertHeading(node, 2, block.heading_1, ctx);
    case "heading_2":
      return convertHeading(node, 3, block.heading_2, ctx);
    case "heading_3":
      return convertHeading(node, 4, block.heading_3, ctx);
    case "heading_4":
      return convertHeading(node, 5, block.heading_4, ctx);
    case "quote":
      warnColor(block, ctx);
      return [
        {
          type: "blockquote",
          children: [
            ...paragraph(block.quote.rich_text, block.id, ctx),
            ...(convertBlocks(node.children, ctx) as BlockContent[]),
          ],
        },
      ];
    case "divider":
      return [{ type: "thematicBreak" }];
    case "code":
      return convertCode(block, ctx);
    case "callout": {
      const { icon, color } = block.callout;
      const attributes: MdxJsxAttribute[] = [];
      if (icon?.type === "emoji") {
        attributes.push(attribute("icon", icon.emoji));
      } else if (
        icon?.type === "file" ||
        icon?.type === "external" ||
        icon?.type === "custom_emoji"
      ) {
        const identifier = ctx.addAsset({
          mapKey: `${block.id}_icon`,
          fileBase: `${block.id}_icon`,
          url: fileSourceUrl(icon),
          key: fileSourceKey(icon),
          identifier: identifierFor("icon", block.id),
        });
        attributes.push(expressionAttribute("icon", identifier));
      }
      if (color !== "default") {
        attributes.push(attribute("color", color));
      }
      return [
        jsxFlow("Callout", attributes, [
          ...paragraph(block.callout.rich_text, block.id, ctx),
          ...convertBlocks(node.children, ctx),
        ]),
      ];
    }
    case "toggle": {
      warnColor(block, ctx);
      const summary = block.toggle.rich_text
        .map((item) => item.plain_text)
        .join("");
      return [
        jsxFlow(
          "Toggle",
          [attribute("summary", summary)],
          convertBlocks(node.children, ctx),
        ),
      ];
    }
    case "column_list":
      return [
        jsxFlow(
          "Columns",
          [],
          node.children.map((column) =>
            jsxFlow("Column", [], convertBlocks(column.children, ctx)),
          ),
        ),
      ];
    case "table":
      return convertTable(node, ctx);
    case "image": {
      const identifier = ctx.addAsset({
        mapKey: block.id,
        fileBase: block.id,
        url: fileSourceUrl(block.image),
        key: fileSourceKey(block.image),
        identifier: identifierFor("img", block.id),
      });
      const caption = richTextToPhrasing(
        block.image.caption,
        ctx.richText(block.id),
      );
      return [
        jsxFlow(
          "Figure",
          [
            expressionAttribute("src", identifier),
            attribute("alt", plainCaption(block.image.caption)),
          ],
          caption.length > 0 ? [{ type: "paragraph", children: caption }] : [],
        ),
      ];
    }
    case "file":
    case "pdf": {
      const source = block.type === "file" ? block.file : block.pdf;
      const url = fileSourceUrl(source);
      const name =
        (block.type === "file" ? block.file.name : "") ||
        plainCaption(source.caption) ||
        decodeURIComponent(new URL(url).pathname.split("/").at(-1) ?? "file");
      const identifier = ctx.addAsset({
        mapKey: block.id,
        fileBase: block.id,
        url,
        key: fileSourceKey(source),
        identifier: identifierFor("file", block.id),
        asUrl: true,
      });
      return [
        jsxFlow("FileLink", [
          expressionAttribute("href", identifier),
          attribute("name", name),
        ]),
      ];
    }
    case "video":
    case "audio":
      ctx.warn(block.id, `${block.type} block skipped`);
      return [];
    case "equation":
      ctx.warn(block.id, "Equation block dropped");
      return [];
    default:
      ctx.warn(block.id, `Unknown block type ${block.type} skipped`);
      return [];
  }
}

export function convertBlocks(
  nodes: BlockNode[],
  ctx: BlockContext,
): RootContent[] {
  const output: RootContent[] = [];
  let group: BlockNode[] = [];

  const flush = () => {
    if (group.length > 0) {
      output.push(convertList(group, ctx));
      group = [];
    }
  };

  for (const node of nodes) {
    const { type } = node.block;
    if (LIST_TYPES.has(type)) {
      if (group.length > 0 && group[0].block.type !== type) {
        flush();
      }
      group.push(node);
      continue;
    }
    flush();
    output.push(...convertBlock(node, ctx));
  }
  flush();

  return output;
}

export function collectHeadings(
  nodes: BlockNode[],
  anchorFor: (richText: RichTextItemResponse[]) => string,
  headings: Record<string, string> = {},
): Record<string, string> {
  for (const node of nodes) {
    const { block } = node;
    switch (block.type) {
      case "heading_1":
        headings[block.id] = anchorFor(block.heading_1.rich_text);
        break;
      case "heading_2":
        headings[block.id] = anchorFor(block.heading_2.rich_text);
        break;
      case "heading_3":
        headings[block.id] = anchorFor(block.heading_3.rich_text);
        break;
      case "heading_4":
        headings[block.id] = anchorFor(block.heading_4.rich_text);
        break;
      default:
    }
    collectHeadings(node.children, anchorFor, headings);
  }
  return headings;
}

export function collectRichText(nodes: BlockNode[]): RichTextItemResponse[] {
  return nodes.flatMap((node) => {
    const content = (node.block as Record<string, unknown>)[node.block.type] as
      | {
          rich_text?: RichTextItemResponse[];
          caption?: RichTextItemResponse[];
          cells?: RichTextItemResponse[][];
        }
      | undefined;
    return [
      ...(content?.rich_text ?? []),
      ...(content?.caption ?? []),
      ...(content?.cells?.flat() ?? []),
      ...collectRichText(node.children),
    ];
  });
}
