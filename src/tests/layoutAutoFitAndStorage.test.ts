import fs from "fs";
import path from "path";
import { describe, it, expect } from "vitest";

describe("Screen Layout Auto-Fit, Sticky Headers & Storage RLS", () => {
  it("enforces horizontal overflow clip and dynamic sidebar widths in index.css", () => {
    const cssPath = path.resolve(process.cwd(), "src/index.css");
    const cssContent = fs.readFileSync(cssPath, "utf8");

    expect(cssContent).toMatch(/overflow-x:\s*(clip|hidden)/);
    expect(cssContent.includes("max-width: 100vw") || cssContent.includes("max-width: 100%")).toBe(true);
    expect(cssContent).toContain("--sidebar-width: 240px");
    expect(cssContent).toContain("calc(100% - var(--sidebar-width))");
    expect(cssContent).toContain(".main-area.sidebar-collapsed");
    expect(cssContent).toContain(".table-wrap");
    expect(cssContent).toContain(".data-table thead th");
    expect(cssContent).toContain("position: sticky");
  });

  it("enforces max-w-full, overflow clip, and min-w-0 in AppShell.tsx", () => {
    const appShellPath = path.resolve(process.cwd(), "src/components/layout/AppShell.tsx");
    const appShellContent = fs.readFileSync(appShellPath, "utf8");

    expect(appShellContent).toContain("max-w-full");
    expect(
      appShellContent.includes("[overflow-x:clip]") || appShellContent.includes("overflow-x-hidden")
    ).toBe(true);
    expect(appShellContent).toContain("min-w-0");
    expect(appShellContent).toContain("<Outlet />");
  });

  it("enforces max-w-full and horizontal tab scrolling on Student Portal", () => {
    const portalPath = path.resolve(process.cwd(), "src/pages/Portal.tsx");
    const portalContent = fs.readFileSync(portalPath, "utf8");

    expect(portalContent).toContain("max-w-full");
    expect(portalContent).toContain("overflow-x-auto max-w-full");
  });

  it("preserves student-photos storage RLS migration 0022", () => {
    const migPath = path.resolve(
      process.cwd(),
      "supabase/migrations/0022_storage_student_photos_rls.sql"
    );
    expect(fs.existsSync(migPath)).toBe(true);
    const migContent = fs.readFileSync(migPath, "utf8");
    expect(migContent).toContain("student_photos_authenticated_insert");
    expect(migContent).toContain("student_photos_public_read");
    expect(migContent).toContain("student_photos_authenticated_update");
  });
});
