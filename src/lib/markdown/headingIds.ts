import { defineHastPlugin } from "satteri";
import { normalizeTitle } from "../headings";

export const headingIdsPlugin = defineHastPlugin({
  name: "normalized-heading-ids",
  element: {
    filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
    visit(node, ctx) {
      if (typeof node.properties.id !== "string") {
        ctx.setProperty(node, "id", normalizeTitle(ctx.textContent(node)));
      }
    },
  },
});
