import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { defineCollection, type SchemaContext } from "astro:content";

function entries(collection: string) {
  return glob({
    base: "./src/content",
    pattern: import.meta.env.DEV
      ? [`${collection}/**/index.mdx`, `.drafts/${collection}/**/index.mdx`]
      : `${collection}/**/index.mdx`,
    generateId: ({ data }) => String(data.slug),
  });
}

const pageSchema = ({ image }: SchemaContext) =>
  z.object({
    title: z.string(),
    slug: z.string(),
    status: z.enum(["listed", "unlisted", "draft"]),
    published: z.string().nullable(),
    edited: z.string().nullable(),
    created: z.string(),
    tags: z.array(z.string()),
    theme: z.string().nullable(),
    themeColor: z.string().nullable(),
    cover: image().optional(),
    coverSource: z.string().nullable(),
    stickers: z.string().nullable(),
    notionId: z.string(),
    notionLastEdited: z.string(),
  });

export const collections = {
  blog: defineCollection({ loader: entries("blog"), schema: pageSchema }),
  pages: defineCollection({ loader: entries("pages"), schema: pageSchema }),
  projects: defineCollection({
    loader: entries("projects"),
    schema: ({ image }) =>
      z.object({
        title: z.string(),
        slug: z.string(),
        status: z.string().nullable(),
        sorting: z.number().nullable(),
        github: z.string().nullable(),
        url: z.string().nullable(),
        cover: image().optional(),
        created: z.string(),
        notionId: z.string(),
        notionLastEdited: z.string(),
      }),
  }),
};
