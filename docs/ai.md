# AI Architecture

## Abstraction Strategy
To prevent hard-coding to a specific AI provider (e.g., OpenAI), all AI operations will be routed through a standard abstraction layer. This allows easy swapping of models based on cost, capability, or API rate limits.

## The AI Provider Interface

```typescript
export interface AIProvider {
  /**
   * Generates a product description.
   */
  generateDescription(productContext: ProductContext, storeStyleContext?: StyleContext): Promise<AIResponse<string>>;

  /**
   * Generates SEO Title and Meta Description.
   */
  generateSeo(productContext: ProductContext): Promise<AIResponse<SeoData>>;

  /**
   * Suggests product tags based on title, description, and category.
   */
  suggestTags(productContext: ProductContext): Promise<AIResponse<string[]>>;
  
  /**
   * Generates descriptive alt text for an image URL.
   */
  generateAltText(imageUrl: string, productContext: ProductContext): Promise<AIResponse<string>>;
}

export interface AIResponse<T> {
  data: T;
  confidence: number;
  provider: string;
  tokensUsed?: number;
}
```

## Provider Implementations
1.  **OpenAIProvider:** Primary provider utilizing `gpt-4o-mini` for fast, cheap bulk operations, and `gpt-4o` for complex style-matching.
2.  **AnthropicProvider:** Alternative provider using `claude-3-haiku` for cost-effective content generation.
3.  **MockProvider:** Returns deterministic fake responses for local development and unit testing to save costs and run offline.

## AI Approval Workflow
1.  **Detection:** Rule engine flags an issue (e.g., missing SEO).
2.  **Generation:** Queue job calls `AIProvider.generateSeo()`.
3.  **Storage:** Result is stored in `ProductRecommendation` with status `PENDING`.
4.  **Review:** Merchant views preview in the dashboard.
5.  **Mutation:** Only on Merchant explicit approval (`status -> APPROVED`) does the app write back to Shopify via the Admin GraphQL API.
