import { renderAsync } from "@resvg/resvg-js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import satori, { type Font } from "satori";
import { buildOgImageJsx } from "./components.tsx";
import { OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "./constants";

const FONT_DIR = "src/resources/fonts/ParcloSerif";

let fontsPromise: Promise<Font[]> | undefined;
function loadFonts(): Promise<Font[]> {
  const load = async (
    file: string,
    name: string,
    weight: Font["weight"],
    style: Font["style"],
  ): Promise<Font> => ({
    name,
    data: await readFile(join(process.cwd(), FONT_DIR, file)),
    weight,
    style,
  });

  fontsPromise ??= Promise.all([
    load("ParcloSerif-Regular.woff", "Parclo Serif", 400, "normal"),
    load("ParcloSerif-Bold.woff", "Parclo Serif", 700, "normal"),
    // Satori caps weights at 900, so Ultra (975) needs its own family
    load("ParcloSerif-UltraItalic.woff", "Parclo Serif Ultra", 900, "italic"),
  ]);
  return fontsPromise;
}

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
  const svg = await satori(await buildOgImageJsx(options), {
    fonts: await loadFonts(),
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
