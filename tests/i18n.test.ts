import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const i18nDir = resolve("i18n");
const files = readdirSync(i18nDir)
  .filter((name) => name.endsWith(".json"))
  .sort();

const enCatalog = JSON.parse(readFileSync(join(i18nDir, "en.json"), "utf8")) as Record<
  string,
  string
>;
const enKeys = Object.keys(enCatalog).sort();

function extractPlaceholders(value: string): string[] {
  return [...value.matchAll(/%[1-9]/g)].map((m) => m[0]).sort();
}

describe("i18n catalogs", () => {
  it("ships multiple language catalogs alongside en.json", () => {
    expect(files.length).toBeGreaterThanOrEqual(10);
    expect(files).toContain("en.json");
  });

  for (const file of files) {
    it(`${file} matches en.json keys and placeholder slots`, () => {
      const catalog = JSON.parse(readFileSync(join(i18nDir, file), "utf8")) as Record<
        string,
        string
      >;
      expect(Object.keys(catalog).sort()).toEqual(enKeys);
      for (const key of enKeys) {
        const value = catalog[key];
        expect(typeof value).toBe("string");
        expect(value?.trim().length).toBeGreaterThan(0);
        expect(extractPlaceholders(value ?? "")).toEqual(extractPlaceholders(enCatalog[key] ?? ""));
      }
    });
  }
});
