import { RuleResult, AnalysisScores } from "../../types/engine";

export interface ScoreWeights {
  content: number;
  images: number;
  seo: number;
  attributes: number;
  storeRules: number;
}

const DEFAULT_WEIGHTS: ScoreWeights = {
  content: 25,
  images: 20,
  seo: 20,
  attributes: 20,
  storeRules: 15,
};

/**
 * Maps an issue's field to the corresponding scoring category.
 */
function getCategoryForField(field: string): keyof ScoreWeights {
  if (field.startsWith("description") || field.startsWith("title")) return "content";
  if (field.startsWith("images") || field === "media") return "images";
  if (field.startsWith("seo")) return "seo";
  if (field === "custom_rule") return "storeRules";
  return "attributes"; // default for tags, vendor, productType, etc.
}

/**
 * Determines the percentage penalty for a specific severity.
 */
function getPenaltyForSeverity(severity: string): number {
  switch (severity) {
    case "CRITICAL":
      return 100; // Drops category to 0 instantly
    case "WARNING":
      return 40;  // Subtracts 40 points from the category 100 base
    case "RECOMMENDATION":
      return 15;  // Subtracts 15 points
    default:
      return 0;
  }
}

/**
 * Calculates the product health score based on the detected issues.
 */
export function calculateHealthScore(
  issues: RuleResult[],
  customWeights?: Partial<ScoreWeights>
): AnalysisScores {
  const weights = { ...DEFAULT_WEIGHTS, ...customWeights };
  
  // Start each category at 100%
  const categoryScores = {
    content: 100,
    images: 100,
    seo: 100,
    attributes: 100,
    storeRules: 100,
  };

  // Apply penalties based on issues
  issues.forEach((issue) => {
    const category = getCategoryForField(issue.field);
    const penalty = getPenaltyForSeverity(issue.severity);
    categoryScores[category] -= penalty;
  });

  // Ensure no category drops below 0
  for (const cat of Object.keys(categoryScores) as (keyof typeof categoryScores)[]) {
    if (categoryScores[cat] < 0) {
      categoryScores[cat] = 0;
    }
  }

  // Calculate weighted overall score
  const overall = Math.round(
    (categoryScores.content * (weights.content / 100)) +
    (categoryScores.images * (weights.images / 100)) +
    (categoryScores.seo * (weights.seo / 100)) +
    (categoryScores.attributes * (weights.attributes / 100)) +
    (categoryScores.storeRules * (weights.storeRules / 100))
  );

  return {
    overall,
    content: categoryScores.content,
    images: categoryScores.images,
    seo: categoryScores.seo,
    attributes: categoryScores.attributes,
  };
}
