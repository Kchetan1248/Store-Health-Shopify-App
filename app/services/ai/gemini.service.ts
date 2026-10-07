import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";
import { AIProvider, AIResponse } from "./provider.interface";
import { NormalizedProduct } from "../../types/product";

export class GeminiService implements AIProvider {
  private genAI: GoogleGenerativeAI;

  constructor(apiKey: string) {
    this.genAI = new GoogleGenerativeAI(apiKey);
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
    If the field is 'metafields', return a compact JSON object whose keys are namespace.key identifiers
    and whose values are non-empty strings. For example: {"custom.material":"Cotton"}.
    If the field is 'image_alt_text', analyze the provided images and return a JSON object (as a string) whose keys are the Image IDs and values are highly descriptive, SEO-friendly Alt-Text strings for those images.
    `;

    const schema = {
      type: SchemaType.OBJECT,
      properties: {
        suggestedValue: {
          type: SchemaType.STRING,
          description: "The new content string to replace the broken field.",
        },
        confidence: {
          type: SchemaType.INTEGER,
          description: "A confidence score from 0 to 100 on how accurate this fix is.",
        },
        reasoning: {
          type: SchemaType.STRING,
          description: "A short 1-sentence explanation of why this fix is good.",
        },
      },
      required: ["suggestedValue", "confidence", "reasoning"],
    };

    // Gemini 1.5 models have been retired. Both current models support the
    // text, image, and structured JSON output used by this service.
    const modelsToTry = ["gemini-3.5-flash-lite", "gemini-3.5-flash"];
    let lastError: any = null;

    for (const modelName of modelsToTry) {
      try {
        const model = this.genAI.getGenerativeModel({
          model: modelName,
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: schema,
            temperature: 0.7,
          },
        });

        const promptParts: any[] = [prompt];
        
        // Add images for Vision if available
        if (field === "image_alt_text" && product.images && product.images.length > 0) {
          for (const img of product.images) {
            try {
              if (img.url) {
                const imgRes = await fetch(img.url);
                const arrayBuffer = await imgRes.arrayBuffer();
                promptParts.push({ text: `Image ID: ${img.id || img.url}` });
                promptParts.push({
                  inlineData: {
                    data: Buffer.from(arrayBuffer).toString("base64"),
                    mimeType: imgRes.headers.get("content-type") || "image/jpeg"
                  }
                });
              }
            } catch (e) {
              console.error("[Gemini] Failed to fetch image for vision: ", e);
            }
          }
        }

        const result = await model.generateContent(promptParts);
        let responseText = result.response.text();
        
        if (!responseText) throw new Error("Empty response from Gemini");

        // Strip markdown block formatting if present
        responseText = responseText.replace(/```json/i, '').replace(/```/g, '').trim();

        return JSON.parse(responseText) as AIResponse;
      } catch (error: any) {
        lastError = error;
        console.warn(`[GeminiService] ${modelName} failed. Trying next model if available... Error: ${error.message}`);
        continue;
      }
    }
    
    // If all models failed, throw the last error
    throw lastError;
  }
}
