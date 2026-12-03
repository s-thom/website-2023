import {
  copyFile,
  mkdir,
  readdir,
  rename,
  rm,
  rmdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";

export async function fileExists(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

export async function dirExists(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

export async function filesIn(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
}

export async function copyFiles(from: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true });
  for (const file of await filesIn(from)) {
    await copyFile(join(from, file), join(to, file));
  }
}

export async function moveFiles(from: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true });
  for (const file of await filesIn(from)) {
    await rename(join(from, file), join(to, file));
  }
}

export async function removeFiles(dir: string, stopAt: string): Promise<void> {
  if (!(await dirExists(dir))) {
    return;
  }
  for (const file of await filesIn(dir)) {
    await rm(join(dir, file));
  }
  let current = dir;
  while (current.startsWith(stopAt) && current !== stopAt) {
    if ((await readdir(current)).length > 0) {
      break;
    }
    await rmdir(current);
    current = dirname(current);
  }
}

export async function writeFileAtomic(
  path: string,
  data: string,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.tmp-${process.pid}`;
  await writeFile(temporary, data);
  await rename(temporary, path);
}
