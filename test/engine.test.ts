import { describe, it, expect } from "vitest";
import { runDeterministicRules } from "../app/services/engine/rule.service";
import { calculateHealthScore } from "../app/services/engine/scoring.service";
import type { NormalizedProduct } from "../app/types/product";

function makeProduct(overrides: Partial<NormalizedProduct> = {}): NormalizedProduct {
  return {
    id: "gid://shopify/Product/1",
    title: "Oak Dining Table",
    handle: "oak-dining-table",
    descriptionHtml: "<p>A solid oak dining table that seats six, finished by hand.</p>",
    descriptionText: "A solid oak dining table that seats six, finished by hand.",
    vendor: "Woodworks",
    productType: "Furniture",
    status: "ACTIVE",
    tags: ["oak", "dining"],
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    seo: { title: "Oak Dining Table", description: "Hand-finished oak table for six." },
    images: [
      { id: "1", url: "https://example.com/1.jpg", altText: "Table front" },
      { id: "2", url: "https://example.com/2.jpg", altText: "Table side" },
    ],
    variantsCount: 1,
    totalInventory: 5,
    metafields: [],
    ...overrides,
  };
}

describe("runDeterministicRules", () => {
  it("finds no issues on a complete product", () => {
    expect(runDeterministicRules(makeProduct())).toEqual([]);
  });

  it("flags a missing description as critical", () => {
    const issues = runDeterministicRules(makeProduct({ descriptionText: "  " }));
    expect(issues).toContainEqual(
      expect.objectContaining({ field: "description", severity: "CRITICAL" }),
    );
  });

  it("warns on a short description", () => {
    const issues = runDeterministicRules(makeProduct({ descriptionText: "Nice table." }));
    expect(issues).toContainEqual(
      expect.objectContaining({ field: "description", severity: "WARNING" }),
    );
  });

  it("flags no images as critical", () => {
    const issues = runDeterministicRules(makeProduct({ images: [] }));
    expect(issues).toContainEqual(
      expect.objectContaining({ field: "images", severity: "CRITICAL" }),
    );
  });

  it("counts images missing alt text", () => {
    const issues = runDeterministicRules(
      makeProduct({
        images: [
          { id: "1", url: "a", altText: null },
          { id: "2", url: "b", altText: "" },
        ],
      }),
    );
    const alt = issues.find((i) => i.field === "images.altText");
    expect(alt?.message).toMatch(/^2 image/);
  });

  it("recommends more than one image", () => {
    const issues = runDeterministicRules(
      makeProduct({ images: [{ id: "1", url: "a", altText: "front" }] }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({ field: "images", severity: "RECOMMENDATION" }),
    );
  });

  it("warns on missing SEO title and description", () => {
    const issues = runDeterministicRules(
      makeProduct({ seo: { title: null, description: "" } }),
    );
    const fields = issues.map((i) => i.field);
    expect(fields).toContain("seo.title");
    expect(fields).toContain("seo.description");
  });

  it("recommends product type, vendor and tags", () => {
    const issues = runDeterministicRules(
      makeProduct({ productType: "", vendor: "", tags: [] }),
    );
    expect(issues.map((i) => i.field).sort()).toEqual(["productType", "tags", "vendor"]);
  });
});

describe("calculateHealthScore", () => {
  it("scores a product with no issues at 100", () => {
    const score = calculateHealthScore([]);
    expect(score.overall).toBe(100);
  });

  it("drops a category to 0 on a critical issue", () => {
    const score = calculateHealthScore([
      { field: "description", message: "", severity: "CRITICAL" },
    ]);
    expect(score.content).toBe(0);
    expect(score.overall).toBe(75); // content weight is 25
  });

  it("never lets a category go below 0", () => {
    const score = calculateHealthScore([
      { field: "seo.title", message: "", severity: "WARNING" },
      { field: "seo.description", message: "", severity: "WARNING" },
      { field: "seo.title", message: "", severity: "WARNING" },
    ]);
    expect(score.seo).toBe(0);
  });

  it("applies custom weights", () => {
    const score = calculateHealthScore(
      [{ field: "images", message: "", severity: "CRITICAL" }],
      { images: 50, content: 20, seo: 10, attributes: 10, storeRules: 10 },
    );
    expect(score.overall).toBe(50);
  });

  it("scores the full rule output end to end", () => {
    const issues = runDeterministicRules(makeProduct({ tags: [] }));
    expect(calculateHealthScore(issues).attributes).toBe(85);
  });
});
