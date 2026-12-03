import type { APIRoute, GetStaticPaths } from "astro";
import { getCollection } from "astro:content";
import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  generateOgImage,
  type GenerateOgImageOptions,
} from "../../../lib/og-images";

async function coverFile(filePath: string | undefined) {
  if (!filePath) {
    return undefined;
  }
  const dir = join(process.cwd(), dirname(filePath));
  const cover = (await readdir(dir)).find((file) => file.startsWith("cover."));
  return cover ? join(dir, cover) : undefined;
}

export const getStaticPaths = (async () => {
  const entries = [
    ...(await getCollection("blog")),
    ...(await getCollection("pages")),
  ];
  return [
    {
      params: { id: "home" },
      props: { layout: "site", title: "Home" } satisfies GenerateOgImageOptions,
    },
    ...(await Promise.all(
      entries.map(async (entry) => ({
        params: { id: entry.data.notionId },
        props: {
          layout: "page",
          title: entry.data.title,
          backgroundImage: entry.data.cover
            ? await coverFile(entry.filePath)
            : undefined,
        } satisfies GenerateOgImageOptions,
      })),
    )),
  ];
}) satisfies GetStaticPaths;

export const GET: APIRoute<GenerateOgImageOptions> = async ({ props }) =>
  new Response(new Uint8Array(await generateOgImage(props)), {
    headers: { "Content-Type": "image/png" },
  });
