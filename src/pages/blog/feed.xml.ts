import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { entryRoute, getListedBlogPosts } from "../../lib/content/collections";

export async function GET(context: APIContext) {
  const posts = await getListedBlogPosts();

  return rss({
    title: "Stuart Thomson’s Blog",
    description: "The blog of Stuart Thomson",
    site: `${context.site!}blog/`,
    items: posts.map((entry) => ({
      title: entry.data.title,
      pubDate: new Date(entry.data.published ?? new Date().toString()),
      link: new URL(entryRoute(entry), context.site).toString(),
    })),
    stylesheet: `${context.site!}static/pretty-feed-v3.xsl`,
  });
}
