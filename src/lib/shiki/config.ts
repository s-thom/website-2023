import {
  transformerNotationDiff,
  transformerNotationErrorLevel,
  transformerNotationFocus,
  transformerNotationHighlight,
  transformerNotationWordHighlight,
  transformerRemoveNotationEscape,
  transformerRenderWhitespace,
} from "@shikijs/transformers";
import { transformerTwoslash } from "@shikijs/twoslash";
import type { ElementContent } from "hast";
import type { ShikiTransformer } from "shiki";

export { syntaxTheme } from "./theme";

export const codeTransformers: ShikiTransformer[] = [
  transformerNotationDiff({ matchAlgorithm: "v3" }),
  transformerNotationHighlight({ matchAlgorithm: "v3" }),
  transformerNotationWordHighlight({ matchAlgorithm: "v3" }),
  transformerNotationFocus({ matchAlgorithm: "v3" }),
  transformerNotationErrorLevel({ matchAlgorithm: "v3" }),
  transformerRenderWhitespace(),
  transformerRemoveNotationEscape(),
  transformerTwoslash({ explicitTrigger: true }),
];

export const codeBlockTransformer: ShikiTransformer = {
  name: "code-block-wrapper",
  pre(node) {
    this.addClassToHast(node, "code-block");
  },
  root(root) {
    root.children = [
      {
        type: "element",
        tagName: "div",
        properties: { class: "block-code" },
        children: root.children as ElementContent[],
      },
    ];
  },
};
