import { extension } from "mime-types";
import { copyFile, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileExists } from "./fs.ts";
import type { AssetMap, AssetRequest } from "./types.ts";

function sniffExtension(data: Uint8Array): string | undefined {
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...data.subarray(start, end));
  if (data[0] === 0x89 && ascii(1, 4) === "PNG") {
    return "png";
  }
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return "jpg";
  }
  if (ascii(0, 4) === "GIF8") {
    return "gif";
  }
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    return "webp";
  }
  if (ascii(4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(8, 12))) {
    return "avif";
  }
  if (ascii(0, 5) === "%PDF-") {
    return "pdf";
  }
  return undefined;
}

export function assetExtension(
  data: Uint8Array,
  contentType: string | null,
  url: string,
): string {
  const sniffed = sniffExtension(data);
  if (sniffed) {
    return sniffed;
  }
  const mimeType = contentType?.split(";")[0].trim().toLowerCase();
  const fromMime =
    mimeType && mimeType !== "application/octet-stream"
      ? extension(mimeType)
      : false;
  if (fromMime) {
    return fromMime;
  }
  const fromUrl = extname(new URL(url).pathname).slice(1).toLowerCase();
  if (fromUrl) {
    return fromUrl;
  }
  throw new Error(`Unable to determine file type of ${url}`);
}

async function download(
  url: string,
): Promise<{ data: Uint8Array; ext: string }> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Downloading ${url} failed with ${response.status}`);
  }
  const data = new Uint8Array(await response.arrayBuffer());
  return {
    data,
    ext: assetExtension(data, response.headers.get("content-type"), url),
  };
}

export interface ResolvedAssets {
  map: AssetMap;
  files: Record<string, string>;
  downloaded: number;
}

export async function resolveAssets(
  requests: AssetRequest[],
  previous: { dir: string; map: AssetMap } | undefined,
  targetDir: string,
): Promise<ResolvedAssets> {
  const map: AssetMap = {};
  const files: Record<string, string> = {};
  let downloaded = 0;

  await Promise.all(
    requests.map(async (request) => {
      const existing = previous?.map[request.mapKey];
      let file: string;
      if (
        previous &&
        existing?.key === request.key &&
        (await fileExists(join(previous.dir, existing.file)))
      ) {
        file = existing.file;
        await copyFile(join(previous.dir, file), join(targetDir, file));
      } else {
        const { data, ext } = await download(request.url);
        file = `${request.fileBase}.${ext}`;
        await writeFile(join(targetDir, file), data);
        downloaded++;
      }
      map[request.mapKey] = { key: request.key, file };
      files[request.mapKey] = file;
    }),
  );

  const sorted = Object.fromEntries(
    Object.entries(map).sort(([a], [b]) => a.localeCompare(b)),
  );
  return { map: sorted, files, downloaded };
}

export function importStatements(
  requests: AssetRequest[],
  files: Record<string, string>,
): string[] {
  return requests
    .filter((request) => request.identifier)
    .map((request) => {
      const specifier = `./${files[request.mapKey]}${request.asUrl ? "?url" : ""}`;
      return `import ${request.identifier} from ${JSON.stringify(specifier)};`;
    });
}
