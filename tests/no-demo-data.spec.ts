import "./sample-data";
import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// seed/ is loaded onto staging on every ship, so it must never hold sample people or circles.
// Sample data for the checks belongs in tests/fixtures/sample-data.sql.
test("seed files hold starter settings only, no sample accounts or sample circles", () => {
  const files = readdirSync("seed").filter((f) => f.endsWith(".sql"));
  for (const file of files) {
    const sql = readFileSync(join("seed", file), "utf8").toLowerCase();
    expect(sql, file).not.toContain("@weallcanada.local");
    expect(sql, file).not.toContain("@demo.weall.local");
    expect(sql, file).not.toMatch(/insert[^;]*into\s+users\b/);
    for (const slug of ["knowledge-building", "'policy'", "liberating-tools", "grassroots"]) {
      expect(sql, file).not.toContain(slug);
    }
  }
});
