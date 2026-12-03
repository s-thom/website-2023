import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { toUuid } from "./convert/links.ts";
import { createNotionSource } from "./notion.ts";
import { formatDiagnostics, formatReport } from "./report.ts";
import { sync, SyncError } from "./sync.ts";

const { values } = parseArgs({
  options: {
    drafts: { type: "boolean", default: false },
    force: { type: "boolean", default: false },
    page: { type: "string" },
    summary: { type: "string" },
  },
});

if (existsSync(".env")) {
  process.loadEnvFile(".env");
}
const token = process.env.NOTION_TOKEN;
if (!token) {
  console.error("NOTION_TOKEN is not set");
  process.exit(1);
}

try {
  const report = await sync(createNotionSource(token), {
    root: process.cwd(),
    drafts: values.drafts,
    force: values.force,
    page: values.page ? toUuid(values.page) : undefined,
    log: (message) => {
      console.log(message);
    },
  });
  const summary = formatReport(report);
  console.log(`\n${summary}`);
  if (values.summary) {
    await writeFile(values.summary, summary);
  }
} catch (err) {
  if (err instanceof SyncError) {
    console.error(
      `${err.message}:\n${formatDiagnostics(err.diagnostics.errors)}`,
    );
    if (err.diagnostics.warnings.length > 0) {
      console.error(
        `\nWarnings:\n${formatDiagnostics(err.diagnostics.warnings)}`,
      );
    }
    process.exit(1);
  }
  throw err;
}
