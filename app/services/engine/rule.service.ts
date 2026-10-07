import { NormalizedProduct } from "../../types/product";
import { RuleResult } from "../../types/engine";

/**
 * Runs the foundational, deterministic rules against a product.
 * These rules do not require AI processing and check for absolute completeness.
 */
export function runDeterministicRules(product: NormalizedProduct): RuleResult[] {
  const issues: RuleResult[] = [];

  // --- CONTENT RULES ---
  if (!product.descriptionText || product.descriptionText.trim().length === 0) {
    issues.push({
      field: "description",
      message: "Product is missing a description.",
      severity: "CRITICAL",
    });
  } else if (product.descriptionText.length < 50) {
    issues.push({
      field: "description",
      message: "Product description is very short (under 50 characters).",
      severity: "WARNING",
    });
  }

  // --- IMAGE RULES ---
  if (!product.images || product.images.length === 0) {
    issues.push({
      field: "images",
      message: "Product has absolutely no images.",
      severity: "CRITICAL",
    });
  } else {
    // Check for alt text on existing images
    let missingAltCount = 0;
    product.images.forEach((img) => {
      if (!img.altText || img.altText.trim() === "") {
        missingAltCount++;
      }
    });

    if (missingAltCount > 0) {
      issues.push({
        field: "images.altText",
        message: `${missingAltCount} image(s) are missing Alt Text for SEO and accessibility.`,
        severity: "WARNING",
      });
    }

    if (product.images.length === 1) {
      issues.push({
        field: "images",
        message: "Product only has 1 image. Consider adding more angles or lifestyle shots.",
        severity: "RECOMMENDATION",
      });
    }
  }

  // --- SEO RULES ---
  if (!product.seo.title || product.seo.title.trim() === "") {
    issues.push({
      field: "seo.title",
      message: "Missing explicit SEO title.",
      severity: "WARNING",
    });
  }

  if (!product.seo.description || product.seo.description.trim() === "") {
    issues.push({
      field: "seo.description",
      message: "Missing explicit SEO meta description.",
      severity: "WARNING",
    });
  }

  // --- DATA & ATTRIBUTES ---
  if (!product.productType || product.productType.trim() === "") {
    issues.push({
      field: "productType",
      message: "Product type is missing. This helps with catalog organization.",
      severity: "RECOMMENDATION",
    });
  }

  if (!product.vendor || product.vendor.trim() === "") {
    issues.push({
      field: "vendor",
      message: "Vendor is missing.",
      severity: "RECOMMENDATION",
    });
  }

  if (!product.tags || product.tags.length === 0) {
    issues.push({
      field: "tags",
      message: "Product has no tags assigned.",
      severity: "RECOMMENDATION",
    });
  }

  return issues;
}
