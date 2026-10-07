import { NormalizedProduct } from "../../types/product";

export interface AIResponse {
  suggestedValue: string;
  confidence: number;
  reasoning: string;
}

export interface AIProvider {
  /**
   * Generates a fix for a specific issue on a product.
   * @param field The field that has an issue (e.g., "description", "seo.title").
   * @param issueMessage The warning/error message detected.
   * @param product The full product context to help the AI generate a relevant fix.
   */
  generateFix(field: string, issueMessage: string, product: NormalizedProduct): Promise<AIResponse>;
}
