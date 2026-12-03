import type { RichTextItemResponse } from "@notionhq/client";
import type { PhrasingContent } from "mdast";
import type { MdxJsxTextElement } from "mdast-util-mdx";

export interface RichTextContext {
  resolveHref(href: string): string;
  resolvePage(pageId: string): string;
  warn(message: string): void;
}

export interface RichTextOptions {
  lineBreaks?: "break" | "jsx";
}

interface Marks {
  bold: boolean;
  italic: boolean;
  strikethrough: boolean;
  underline: boolean;
  code: boolean;
  color: string;
}

interface Segment {
  text: string;
  marks: Marks;
  href: string | null;
}

function itemText(item: RichTextItemResponse): string {
  switch (item.type) {
    case "text":
      return item.text.content;
    case "mention":
      return item.mention.type === "user" ? "" : item.plain_text;
    case "equation":
      return "";
    default:
      return (item as RichTextItemResponse).plain_text;
  }
}

export function richTextToPlainText(items: RichTextItemResponse[]): string {
  return items.map(itemText).join("");
}

function itemHref(
  item: RichTextItemResponse,
  ctx: RichTextContext,
): string | null {
  if (item.type === "mention") {
    const { mention } = item;
    switch (mention.type) {
      case "page":
        return ctx.resolvePage(mention.page.id);
      case "link_preview":
        return mention.link_preview.url;
      case "link_mention":
        return mention.link_mention.href;
      default:
        return null;
    }
  }

  const href = item.type === "text" ? item.text.link?.url : item.href;
  return href ? ctx.resolveHref(href) : null;
}

function toSegments(
  items: RichTextItemResponse[],
  ctx: RichTextContext,
): Segment[] {
  const segments: Segment[] = [];
  for (const item of items) {
    if (item.type === "equation") {
      ctx.warn(`Equation "${item.equation.expression}" dropped`);
      continue;
    }
    if (item.type === "mention" && item.mention.type === "user") {
      continue;
    }

    const { annotations } = item;
    if (annotations.underline) {
      ctx.warn("Underlined text");
    }
    if (annotations.color !== "default") {
      ctx.warn(`Coloured text (${annotations.color})`);
    }

    const segment: Segment = {
      text: itemText(item),
      marks: { ...annotations },
      href: itemHref(item, ctx),
    };
    if (segment.text === "") {
      continue;
    }

    const previous = segments.at(-1);
    if (
      previous &&
      previous.href === segment.href &&
      JSON.stringify(previous.marks) === JSON.stringify(segment.marks)
    ) {
      previous.text += segment.text;
    } else {
      segments.push(segment);
    }
  }
  return segments;
}

function jsxText(
  name: string,
  attributes: Record<string, string>,
  children: PhrasingContent[],
): MdxJsxTextElement {
  return {
    type: "mdxJsxTextElement",
    name,
    attributes: Object.entries(attributes).map(([key, value]) => ({
      type: "mdxJsxAttribute",
      name: key,
      value,
    })),
    children,
  };
}

function textWithBreaks(
  text: string,
  lineBreaks: "break" | "jsx",
): PhrasingContent[] {
  const nodes: PhrasingContent[] = [];
  text.split("\n").forEach((line, index) => {
    if (index > 0) {
      nodes.push(
        lineBreaks === "jsx" ? jsxText("br", {}, []) : { type: "break" },
      );
    }
    if (line) {
      nodes.push({ type: "text", value: line });
    }
  });
  return nodes;
}

function wrapSegment(
  text: string,
  marks: Marks,
  lineBreaks: "break" | "jsx",
): PhrasingContent[] {
  let nodes: PhrasingContent[] = marks.code
    ? [{ type: "inlineCode", value: text.replace(/\n/g, " ") }]
    : textWithBreaks(text, lineBreaks);

  if (marks.strikethrough) {
    nodes = [{ type: "delete", children: nodes }];
  }
  if (marks.italic) {
    nodes = [{ type: "emphasis", children: nodes }];
  }
  if (marks.bold) {
    nodes = [{ type: "strong", children: nodes }];
  }
  if (marks.underline) {
    nodes = [jsxText("u", {}, nodes)];
  }
  if (marks.color !== "default") {
    nodes = [jsxText("span", { class: `color-${marks.color}` }, nodes)];
  }
  return nodes;
}

function segmentToNodes(
  segment: Segment,
  lineBreaks: "break" | "jsx",
): PhrasingContent[] {
  const { marks } = segment;
  const needsFlanking =
    marks.bold || marks.italic || marks.strikethrough || marks.code;

  let nodes: PhrasingContent[];
  if (needsFlanking) {
    const [, leading, core, trailing] = /^(\s*)([\s\S]*?)(\s*)$/.exec(
      segment.text,
    )!;
    nodes = [
      ...textWithBreaks(leading, lineBreaks),
      ...(core ? wrapSegment(core, marks, lineBreaks) : []),
      ...textWithBreaks(trailing, lineBreaks),
    ];
  } else {
    nodes = wrapSegment(segment.text, marks, lineBreaks);
  }

  if (segment.href !== null) {
    return [{ type: "link", url: segment.href, children: nodes }];
  }
  return nodes;
}

function canMerge(a: PhrasingContent, b: PhrasingContent): boolean {
  if (a.type !== b.type) {
    return false;
  }
  switch (a.type) {
    case "text":
    case "strong":
    case "emphasis":
    case "delete":
      return true;
    case "link":
      return a.url === (b as typeof a).url;
    case "mdxJsxTextElement":
      return (
        a.name === (b as typeof a).name &&
        JSON.stringify(a.attributes) ===
          JSON.stringify((b as typeof a).attributes)
      );
    default:
      return false;
  }
}

export function mergePhrasing(nodes: PhrasingContent[]): PhrasingContent[] {
  const merged: PhrasingContent[] = [];
  for (const node of nodes) {
    const previous = merged.at(-1);
    if (previous && canMerge(previous, node)) {
      if (previous.type === "text" && node.type === "text") {
        previous.value += node.value;
      } else if ("children" in previous && "children" in node) {
        previous.children.push(...node.children);
      }
      continue;
    }
    merged.push(node);
  }

  for (const node of merged) {
    if ("children" in node) {
      node.children = mergePhrasing(node.children);
    }
  }
  return merged;
}

export function richTextToPhrasing(
  items: RichTextItemResponse[],
  ctx: RichTextContext,
  options: RichTextOptions = {},
): PhrasingContent[] {
  const lineBreaks = options.lineBreaks ?? "break";
  const segments = toSegments(items, ctx);
  if (segments.length > 0) {
    segments[0].text = segments[0].text.trimStart();
    segments[segments.length - 1].text =
      segments[segments.length - 1].text.trimEnd();
  }
  const nodes = segments
    .filter((segment) => segment.text !== "")
    .flatMap((segment) => segmentToNodes(segment, lineBreaks));
  return mergePhrasing(nodes);
}
