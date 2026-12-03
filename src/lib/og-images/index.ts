import { renderAsync } from "@resvg/resvg-js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import satori from "satori";
import { buildOgImageJsx } from "./components.tsx";
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "./constants";

let robotoPromise: Promise<Buffer> | undefined;

export interface GenerateOgImageOptions {
  layout: "site" | "page" | "blog";
  title: string;
  backgroundImage?: string;
}

export interface OgImageInfo {
  url: string;
  width: number;
  height: number;
  mimeType: string;
}

export function getOgImageInfo(id: string, site: URL | undefined): OgImageInfo {
  return {
    url: new URL(`/static/og/${id}.png`, site).toString(),
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    mimeType: "image/png",
  };
}

export async function generateOgImage(
  options: GenerateOgImageOptions,
): Promise<Buffer> {
  robotoPromise ??= readFile(
    join(
      process.cwd(),
      "node_modules/@fontsource/roboto/files/roboto-latin-400-normal.woff",
    ),
  );

  const svg = await satori(await buildOgImageJsx(options), {
    fonts: [
      {
        name: "Roboto",
        data: await robotoPromise,
        weight: 400,
        style: "normal",
      },
    ],
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
  });

  const png = await renderAsync(svg, {
    background: "rgba(255, 255, 255, 1)",
    font: {
      // Satori renders text as SVG paths, so no fonts are necessary when rendering the PNG
      loadSystemFonts: false,
    },
    imageRendering: 0,
    dpi: 192,
  });
  return png.asPng();
}
