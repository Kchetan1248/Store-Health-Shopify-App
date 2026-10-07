import { NormalizedProduct } from "../../types/product";
import { runDeterministicRules } from "./rule.service";
import { calculateHealthScore } from "./scoring.service";
import prisma from "../../db.server";

/**
 * Analyzes a product using deterministic rules and persists the result to the database.
 */
export async function analyzeProduct(storeId: string, product: NormalizedProduct) {
  // 1. Run the rules
  const ruleResults = runDeterministicRules(product);

  // 2. Ensure the product exists in our DB cache
  const dbProduct = await prisma.product.upsert({
    where: {
      storeId_shopifyProductId: {
        storeId,
        shopifyProductId: product.id,
      },
    },
    create: {
      storeId,
      shopifyProductId: product.id,
      title: product.title,
      status: product.status,
    },
    update: {
      title: product.title,
      status: product.status,
    },
  });

  // 3. Calculate Scores
  const scores = calculateHealthScore(ruleResults);

  // 4. Create the Analysis Record
  const analysis = await prisma.productAnalysis.create({
    data: {
      productId: dbProduct.id,
      scoreOverall: scores.overall,
      scoreContent: scores.content,
      scoreImages: scores.images,
      scoreSeo: scores.seo,
      scoreAttributes: scores.attributes,
    },
  });

  // 5. Save the detected issues
  if (ruleResults.length > 0) {
    const issueData = ruleResults.map((result) => ({
      analysisId: analysis.id,
      field: result.field,
      message: result.message,
      severity: result.severity,
      // Status is "OPEN" by default in the schema
    }));

    await prisma.productIssue.createMany({
      data: issueData,
    });
  }

  // 5. Return the full analysis with issues attached
  return await prisma.productAnalysis.findUnique({
    where: { id: analysis.id },
    include: {
      issues: true,
    },
  });
}
