import type { Root, RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown, gfmToMarkdown } from "mdast-util-gfm";
import { mdxFromMarkdown, mdxToMarkdown } from "mdast-util-mdx";
import { toMarkdown } from "mdast-util-to-markdown";
import { toString } from "mdast-util-to-string";
import { gfm } from "micromark-extension-gfm";
import { mdxjs } from "micromark-extension-mdxjs";

export function stringifyBody(children: RootContent[]): string {
  const root: Root = { type: "root", children };
  return toMarkdown(root, {
    extensions: [gfmToMarkdown(), mdxToMarkdown()],
    bullet: "-",
    emphasis: "_",
    strong: "*",
    rule: "-",
    fences: true,
    listItemIndent: "one",
  });
}

export function parseBody(body: string): Root {
  return fromMarkdown(body, {
    extensions: [mdxjs(), gfm()],
    mdastExtensions: [mdxFromMarkdown(), gfmFromMarkdown()],
  });
}

const NON_TEXT_NODES = new Set([
  "code",
  "mdxjsEsm",
  "mdxFlowExpression",
  "mdxTextExpression",
]);

function blockTexts(nodes: RootContent[]): string[] {
  return nodes.flatMap((node) => {
    if (NON_TEXT_NODES.has(node.type)) {
      return [];
    }
    if (
      (node.type === "mdxJsxFlowElement" ||
        node.type === "mdxJsxTextElement") &&
      node.children.length === 0
    ) {
      return [];
    }
    if (
      node.type === "paragraph" ||
      node.type === "heading" ||
      node.type === "tableCell"
    ) {
      return [toString(node)];
    }
    return "children" in node ? blockTexts(node.children) : [];
  });
}

export function bodyToPlainText(body: string): string {
  return blockTexts(parseBody(body).children)
    .filter((text) => text.trim() !== "")
    .join("\n\n");
}

export function serializeFrontmatter(data: Record<string, unknown>): string {
  const lines = Object.entries(data)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`);
  return `---\n${lines.join("\n")}\n---\n`;
}

export function parseFrontmatter(source: string): {
  data: Record<string, unknown>;
  body: string;
} {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(source);
  if (!match) {
    throw new Error("Missing frontmatter");
  }
  const data: Record<string, unknown> = {};
  for (const line of match[1].split("\n")) {
    const separator = line.indexOf(": ");
    if (separator === -1) {
      throw new Error(`Unexpected frontmatter line: ${line}`);
    }
    data[line.slice(0, separator)] = JSON.parse(line.slice(separator + 2));
  }
  return { data, body: source.slice(match[0].length) };
}

export function composeMdx(
  frontmatter: Record<string, unknown>,
  imports: string[],
  body: string,
): string {
  const sections = [imports.join("\n"), body.trimEnd()].filter(Boolean);
  return `${serializeFrontmatter(frontmatter)}\n${sections.join("\n\n")}\n`;
}
