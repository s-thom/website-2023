import type { Diagnostic, Diagnostics } from "./types.ts";

export interface EntryChange {
  label: string;
  title: string;
}

export interface SyncReport {
  added: EntryChange[];
  changed: EntryChange[];
  removed: EntryChange[];
  warnings: Diagnostic[];
}

export class DiagnosticCollector implements Diagnostics {
  readonly warnings: Diagnostic[] = [];
  readonly errors: Diagnostic[] = [];

  warn(entry: string, blockId: string | undefined, message: string) {
    this.warnings.push({ entry, blockId, message });
  }

  error(entry: string, blockId: string | undefined, message: string) {
    this.errors.push({ entry, blockId, message });
  }
}

function groupDiagnostics(diagnostics: Diagnostic[]): string[] {
  const groups = new Map<
    string,
    { entry: string; message: string; blocks: string[] }
  >();
  for (const { entry, blockId, message } of diagnostics) {
    const key = `${entry}\0${message}`;
    const group = groups.get(key) ?? { entry, message, blocks: [] };
    if (blockId && !group.blocks.includes(blockId)) {
      group.blocks.push(blockId);
    }
    groups.set(key, group);
  }
  return [...groups.values()].map(({ entry, message, blocks }) => {
    const where =
      blocks.length > 0
        ? ` (block ${blocks.map((b) => `\`${b}\``).join(", ")})`
        : "";
    return `\`${entry}\`${where}: ${message}`;
  });
}

export function formatDiagnostics(diagnostics: Diagnostic[]): string {
  return groupDiagnostics(diagnostics)
    .map((line) => `- ${line}`)
    .join("\n");
}

export function formatReport(report: SyncReport): string {
  const section = (heading: string, lines: string[]) =>
    lines.length > 0
      ? [`### ${heading}`, "", ...lines.map((line) => `- ${line}`), ""]
      : [];
  const entries = (changes: EntryChange[]) =>
    changes.map(({ label, title }) => `\`${label}\` ${title}`);

  const lines = [
    ...section("Added", entries(report.added)),
    ...section("Changed", entries(report.changed)),
    ...section("Removed", entries(report.removed)),
    ...section("Warnings", groupDiagnostics(report.warnings)),
  ];
  return lines.length > 0 ? lines.join("\n") : "No content changes.\n";
}
