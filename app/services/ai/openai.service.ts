import OpenAI from "openai";
import { AIProvider, AIResponse } from "./provider.interface";
import { NormalizedProduct } from "../../types/product";

export class OpenAIService implements AIProvider {
  private openai: OpenAI;

  constructor(apiKey: string) {
    this.openai = new OpenAI({ apiKey });
  }

  async generateFix(field: string, issueMessage: string, product: NormalizedProduct): Promise<AIResponse> {
    const prompt = `
    You are an expert Shopify eCommerce copywriter and SEO specialist.
    A product has failed a catalog quality check.
    
    Target Field to Fix: ${field}
    Issue Detected: ${issueMessage}
    
    Product Context:
    Title: ${product.title}
    Vendor: ${product.vendor}
    Product Type: ${product.productType}
    Tags: ${product.tags.join(", ")}
    Current Description: ${product.descriptionText || "None"}
    
    Your task is to generate the perfect replacement value for the '${field}'.
    If it's SEO, make it click-worthy. If it's a description, make it engaging and descriptive.
    
    Return your response strictly in the following JSON format:
    {
      "suggestedValue": "The new content string",
      "confidence": 95,
      "reasoning": "A short 1-sentence explanation of why this fix is good."
    }
    `;

    try {
      const response = await this.openai.chat.completions.create({
        model: "gpt-4o-mini", // Using the fast, cost-effective model
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
        temperature: 0.7,
      });

      const resultString = response.choices[0].message.content;
      if (!resultString) throw new Error("Empty response from OpenAI");

      const resultJson = JSON.parse(resultString) as AIResponse;
      return resultJson;
    } catch (error) {
      console.error("OpenAI generation failed:", error);
      throw error;
    }
  }
}
