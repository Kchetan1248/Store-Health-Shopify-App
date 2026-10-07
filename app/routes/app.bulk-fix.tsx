import { LoaderFunctionArgs, ActionFunctionArgs, json, redirect } from "@remix-run/node";
import { useLoaderData, useNavigate, useFetcher, useSubmit } from "@remix-run/react";
import { useState, useEffect } from "react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  Text,
  Badge,
  InlineStack,
  Box,
  Spinner,
  Checkbox,
  Divider,
  EmptyState
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { GeminiService } from "../services/ai/gemini.service";
import { enqueueJob } from "../services/engine/queue.service";

// The free Gemini tier rejects bursts. Stagger automatic bulk requests so each
// row can receive a suggestion without exhausting the request-per-minute quota.
const BULK_GENERATION_INTERVAL_MS = 13_000;
const queuedIssueIds = new Set<string>();
let nextBulkGenerationAt = 0;

function scheduleBulkGeneration(callback: () => void) {
  const scheduledAt = Math.max(Date.now(), nextBulkGenerationAt);
  nextBulkGenerationAt = scheduledAt + BULK_GENERATION_INTERVAL_MS;
  window.setTimeout(callback, scheduledAt - Date.now());
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const idsParam = url.searchParams.get("ids");
  if (!idsParam) return json({ products: [] });

  const store = await prisma.store.findUnique({ where: { shop: session.shop } });
  if (!store) return json({ products: [] });

  const ids = idsParam.split(",");
  const productIds = ids.map(id => `gid://shopify/Product/${id}`);

  // Fetch products and their issues
  const products = await prisma.product.findMany({
    where: {
      storeId: store.id,
      shopifyProductId: { in: productIds }
    },
    include: {
      analyses: {
        orderBy: { analyzedAt: 'desc' },
        take: 1,
        include: {
          issues: {
            where: {
              status: { not: "RESOLVED" },
              field: { in: ["seo_title", "seo_description", "description", "vendor", "product_type", "metafields", "image_alt_text"] }
            },
            include: {
              recommendations: {
                take: 1
              }
            }
          }
        }
      }
    }
  });

  return json({ products });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "generate") {
    const issueId = formData.get("issueId") as string;
    const issue = await prisma.productIssue.findUnique({ where: { id: issueId }, include: { analysis: { include: { product: true } } } });
    if (!issue) return json({ error: "Issue not found" }, { status: 404 });

    const product = issue.analysis.product;
    let productContext: any = {
      id: product.shopifyProductId,
      title: product.title,
      status: product.status,
      vendor: product.vendor || "Shopify Store",
      productType: product.productType || "Product",
      tags: product.tags ? JSON.parse(product.tags) : [],
      descriptionText: product.descriptionText || "",
      images: [] as {id: string, url: string, altText: string}[],
      seo: { title: "", description: "" }
    };

    if (issue.field === "image_alt_text") {
      try {
        const response = await admin.graphql(`
          query {
            product(id: "${issue.analysis.product.shopifyProductId}") {
              images(first: 10) {
                edges {
                  node {
                    id
                    url
                    altText
                  }
                }
              }
            }
          }
        `);
        const data = await response.json();
        const productImages = data.data?.product?.images?.edges.map((e: any) => e.node) || [];
        const targetIds = JSON.parse(issue.originalValue || "[]");
        productContext.images = targetIds.length > 0 ? productImages.filter((img: any) => targetIds.includes(img.id)) : productImages;
      } catch (e) {
        console.error("Failed to fetch product images for AI vision context", e);
      }
    }

    try {
      const aiService = new GeminiService(process.env.GEMINI_API_KEY || "");
      const aiResponse = await aiService.generateFix(issue.field, issue.message, productContext);

      await prisma.productRecommendation.create({
        data: {
          issueId: issue.id,
          suggestedValue: aiResponse.suggestedValue,
          aiConfidence: aiResponse.confidence,
          status: "PENDING"
        }
      });

      return json({ success: true });
    } catch (error) {
      console.error("Failed to generate bulk AI suggestion", error);
      // A fetcher treats non-2xx action responses as route errors. Return normal
      // data so the individual item can display its message without crashing the page.
      return json({
        error: "AI suggestion could not be generated. Check the Gemini API key and project permissions, then try again.",
      });
    }
  }

  if (intent === "applyAll") {
    const fixesStr = formData.get("fixes") as string;
    const fixes = JSON.parse(fixesStr);
    
    const store = await prisma.store.findUnique({ where: { shop: session.shop } });
    if (store) {
      await enqueueJob(store.id, "BULK_APPLY_FIXES", JSON.stringify({ fixes }));
    }
    
    return redirect("/app");
  }

  return json({ success: false });
};

// Auto-generating component
function IssueRow({ issue, selected, onToggle }: { issue: any, selected: boolean, onToggle: () => void }) {
  const fetcher = useFetcher<{ error?: string }>();
  const recommendation = issue.recommendations?.[0];
  const generationError = fetcher.data?.error;

  useEffect(() => {
    if (!recommendation && fetcher.state === "idle" && !fetcher.data && !queuedIssueIds.has(issue.id)) {
      queuedIssueIds.add(issue.id);
      scheduleBulkGeneration(() => {
        fetcher.submit({ intent: "generate", issueId: issue.id }, { method: "post" });
      });
    }
  }, [recommendation, fetcher, issue.id]);

  return (
    <Box paddingBlock="200" paddingInline="300" background={selected ? "bg-surface-active" : "bg-surface"}>
      <InlineStack align="space-between" blockAlign="center">
        <InlineStack gap="300" blockAlign="center">
          <Checkbox checked={selected} onChange={onToggle} label="" />
          <BlockStack gap="100">
            <Text as="span" variant="bodyMd" fontWeight="semibold">
              {issue.field.replace("_", " ").toUpperCase()}
            </Text>
            {recommendation ? (
              <Text as="p" variant="bodySm" tone="success">
                Suggested: {recommendation.suggestedValue.substring(0, 100)}{recommendation.suggestedValue.length > 100 ? '...' : ''}
              </Text>
            ) : generationError ? (
              <Text as="p" variant="bodySm" tone="critical">{generationError}</Text>
            ) : (
              <InlineStack gap="200" blockAlign="center">
                <Spinner size="small" />
                <Text as="span" variant="bodySm" tone="subdued">Generating AI suggestion...</Text>
              </InlineStack>
            )}
          </BlockStack>
        </InlineStack>
        {recommendation && (
          <Badge tone={recommendation.aiConfidence > 80 ? "success" : "warning"}>
            {recommendation.aiConfidence}% Match
          </Badge>
        )}
      </InlineStack>
    </Box>
  );
}

export default function BulkAutoFix() {
  const { products } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const submit = useSubmit();

  // Selected fixes: map of issueId -> boolean
  const [selectedFixes, setSelectedFixes] = useState<Record<string, boolean>>({});

  useEffect(() => {
    // Initialize all issues to be selected by default
    const initialSelection: Record<string, boolean> = {};
    products.forEach((product: any) => {
      const issues = product.analyses[0]?.issues || [];
      issues.forEach((issue: any) => {
        initialSelection[issue.id] = true;
      });
    });
    setSelectedFixes(initialSelection);
  }, [products]);

  const toggleFix = (issueId: string) => {
    setSelectedFixes(prev => ({ ...prev, [issueId]: !prev[issueId] }));
  };

  const handleApplyAll = () => {
    const fixesToApply: any[] = [];
    products.forEach((product: any) => {
      const issues = product.analyses[0]?.issues || [];
      issues.forEach((issue: any) => {
        if (selectedFixes[issue.id] && issue.recommendations?.[0]) {
          fixesToApply.push({
            productId: product.shopifyProductId,
            issueId: issue.id,
            recommendationId: issue.recommendations[0].id,
            field: issue.field,
            value: issue.recommendations[0].suggestedValue
          });
        }
      });
    });

    submit(
      { intent: "applyAll", fixes: JSON.stringify(fixesToApply) },
      { method: "post" }
    );
  };

  if (products.length === 0) {
    return (
      <Page title="Bulk Auto-Fix" backAction={{ content: 'Dashboard', onAction: () => navigate("/app") }}>
        <EmptyState heading="No products selected" image="">
          <p>Please select products from the dashboard to use Bulk Auto-Fix.</p>
        </EmptyState>
      </Page>
    );
  }

  const totalSelected = Object.values(selectedFixes).filter(Boolean).length;

  return (
    <Page 
      title="Bulk Auto-Fix Preview" 
      backAction={{ content: 'Dashboard', onAction: () => navigate("/app") }}
      primaryAction={{
        content: `Apply ${totalSelected} Fixes to Shopify`,
        onAction: handleApplyAll,
        disabled: totalSelected === 0
      }}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {products.map((product: any) => {
              const issues = product.analyses[0]?.issues || [];
              if (issues.length === 0) return null;

              return (
                <Card key={product.id} padding="0">
                  <Box padding="300">
                    <Text as="h3" variant="headingMd">{product.title}</Text>
                  </Box>
                  <Divider />
                  <BlockStack gap="0">
                    {issues.map((issue: any) => (
                      <IssueRow 
                        key={issue.id} 
                        issue={issue} 
                        selected={!!selectedFixes[issue.id]} 
                        onToggle={() => toggleFix(issue.id)} 
                      />
                    ))}
                  </BlockStack>
                </Card>
              );
            })}
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
