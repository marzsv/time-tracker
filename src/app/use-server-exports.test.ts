import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

/**
 * Next.js rejects a module marked `"use server"` that exports anything other
 * than an async function, and it does so at runtime — when an action is first
 * invoked — so neither `tsc`, `eslint` nor `next build` catches it. This test
 * closes that gap.
 *
 * Types and interfaces are fine: they are erased before the module runs.
 */
const SOURCE_ROOT = path.resolve(import.meta.dirname, "..");

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx"]);

const USE_SERVER_DIRECTIVE = /^\s*(?:\/\/.*\n|\/\*[\s\S]*?\*\/\n|\s)*["']use server["']/;

function listSourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      return entry.name === "generated" ? [] : listSourceFiles(fullPath);
    }

    return SOURCE_EXTENSIONS.has(path.extname(entry.name)) ? [fullPath] : [];
  });
}

function findUseServerFiles(): string[] {
  return listSourceFiles(SOURCE_ROOT).filter((file) =>
    USE_SERVER_DIRECTIVE.test(fs.readFileSync(file, "utf8")),
  );
}

const useServerFiles = findUseServerFiles();

describe('modules marked "use server"', () => {
  test("there is at least one, otherwise this suite is vacuous", () => {
    // Arrange & Act
    const found = useServerFiles;

    // Assert
    expect(found.length).toBeGreaterThan(0);
  });

  test.each(useServerFiles.map((file) => path.relative(SOURCE_ROOT, file)))(
    "%s exports only functions",
    async (relativePath) => {
      // Arrange
      const exported = (await import(
        path.join(SOURCE_ROOT, relativePath)
      )) as Record<string, unknown>;

      // Act
      const offending = Object.entries(exported)
        .filter(([, value]) => typeof value !== "function")
        .map(([name, value]) => `${name} (${typeof value})`);

      // Assert
      expect(offending).toEqual([]);
    },
  );
});
