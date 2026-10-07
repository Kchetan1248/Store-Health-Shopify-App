import { LoaderFunctionArgs, ActionFunctionArgs, json } from "@remix-run/node";
import { useLoaderData, useNavigate, useFetcher, useRouteError, isRouteErrorResponse } from "@remix-run/react";
import { useState, useCallback } from "react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  Text,
  Badge,
  ProgressBar,
  InlineStack,
  Box,
  Button,
  Icon,
  Divider,
  EmptyState,
  Collapsible
} from "@shopify/polaris";
import { InfoIcon, AlertTriangleIcon, AlertCircleIcon, StarIcon, CheckIcon, MinusIcon } from "@shopify/polaris-icons";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { GeminiService } from "../services/ai/gemini.service";
import { applyProductFix } from "../services/shopify/product.service";
import { logAction } from "../services/engine/audit.service";
import { calculateHealthScore } from "../services/engine/scoring.service";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const productId = `gid://shopify/Product/${params.id}`;

  const store = await prisma.store.findUnique({ where: { shop: session.shop } });
  if (!store) throw new Response("Store Not Found", { status: 404 });

  const product = await prisma.product.findUnique({
    where: {
      storeId_shopifyProductId: {
        storeId: store.id,
        shopifyProductId: productId,
      },
    },
    include: {
      analyses: {
        orderBy: { analyzedAt: "desc" },
        take: 1,
        include: {
          issues: {
            include: {
              recommendations: true
            }
          },
        },
      },
    },
  });

  if (!product || product.analyses.length === 0) {
    throw new Response("Product or Analysis Not Found", { status: 404 });
  }

  const latestAnalysis = product.analyses[0];
  const unresolvedIssues = latestAnalysis.issues.filter((issue) => issue.status !== "RESOLVED");
  const scores = calculateHealthScore(
    unresolvedIssues.map(({ field, severity, message }) => ({ field, severity, message })),
    {
      content: store.weightContent,
      images: store.weightImages,
      seo: store.weightSeo,
      attributes: store.weightAttributes,
      storeRules: store.weightStoreRules,
    },
  );

  // Keep analyses created before score recalculation was introduced in sync too.
  if (
    latestAnalysis.scoreOverall !== scores.overall ||
    latestAnalysis.scoreContent !== scores.content ||
    latestAnalysis.scoreImages !== scores.images ||
    latestAnalysis.scoreSeo !== scores.seo ||
    latestAnalysis.scoreAttributes !== scores.attributes
  ) {
    await prisma.productAnalysis.update({
      where: { id: latestAnalysis.id },
      data: {
        scoreOverall: scores.overall,
        scoreContent: scores.content,
        scoreImages: scores.images,
        scoreSeo: scores.seo,
        scoreAttributes: scores.attributes,
      },
    });
  }

  return json({
    product,
    analysis: { ...latestAnalysis, ...scores },
    issues: latestAnalysis.issues,
  });
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const intent = formData.get("intent") as string;
  const issueId = formData.get("issueId") as string;
  
  if (!issueId) return json({ error: "No issueId provided" }, { status: 400 });

  if (intent === "applyFix") {
    const recommendationId = formData.get("recommendationId") as string;
    
    // 1. Fetch the recommendation and issue
    const recommendation = await prisma.productRecommendation.findUnique({
      where: { id: recommendationId },
      include: { issue: { include: { analysis: { include: { product: true } } } } }
    });

    if (!recommendation) return json({ error: "Recommendation not found" }, { status: 404 });

    const issue = recommendation.issue;
    const product = issue.analysis.product;
    const analysis = issue.analysis;

    try {
      // 2. Apply fix to Shopify via GraphQL
      await applyProductFix(
        admin.graphql,
        product.shopifyProductId,
        issue.field,
        recommendation.suggestedValue
      );

      const store = await prisma.store.findUnique({ where: { shop: session.shop } });
      
      // 3. Log the audit
      await logAction({
        storeId: store ? store.id : session.id,
        entity: "Product",
        entityId: product.shopifyProductId,
        action: `AUTO_FIX_APPLIED`,
        beforeState: { [issue.field]: "missing_or_invalid" },
        afterState: { [issue.field]: recommendation.suggestedValue },
        triggeredBy: "MERCHANT",
      });

      // 4. Recalculate the score from unresolved issues; fixed increments leave stale results.
      let fieldStatuses: Record<string, any> = {};
      if (analysis.fieldStatuses) {
        try {
          fieldStatuses = JSON.parse(analysis.fieldStatuses);
        } catch(e) {}
      }

      if (fieldStatuses[issue.field]) {
        fieldStatuses[issue.field] = {
          status: "AVAILABLE",
          message: "Fixed via Auto-Fix"
        };
      }
      
      const analysisIssues = await prisma.productIssue.findMany({
        where: { analysisId: analysis.id },
      });
      const unresolvedIssues = analysisIssues.filter(
        (analysisIssue) =>
          analysisIssue.id !== issue.id && analysisIssue.status !== "RESOLVED",
      );
      const scores = calculateHealthScore(
        unresolvedIssues.map(({ field, severity, message }) => ({ field, severity, message })),
        store
          ? {
              content: store.weightContent,
              images: store.weightImages,
              seo: store.weightSeo,
              attributes: store.weightAttributes,
              storeRules: store.weightStoreRules,
            }
          : undefined,
      );

      // 5. Update Database Statuses
      await prisma.$transaction([
        prisma.productRecommendation.update({
          where: { id: recommendationId },
          data: { status: "APPROVED", appliedAt: new Date() }
        }),
        prisma.productIssue.update({
          where: { id: issue.id },
          data: { status: "RESOLVED" }
        }),
        prisma.productAnalysis.update({
          where: { id: analysis.id },
          data: { 
            fieldStatuses: JSON.stringify(fieldStatuses),
            scoreOverall: scores.overall,
            scoreSeo: scores.seo,
            scoreContent: scores.content,
            scoreImages: scores.images,
            scoreAttributes: scores.attributes
          }
        })
      ]);

      return json({ success: true, applied: true });
    } catch (error: any) {
      return json({ error: error.message }, { status: 500 });
    }
  }

  // 1. Fetch the exact issue and its parent product context
  const issue = await prisma.productIssue.findUnique({
    where: { id: issueId },
    include: { analysis: { include: { product: true } } }
  });

  if (!issue) return json({ error: "Issue not found" }, { status: 404 });

  const product = issue.analysis.product;
  
  // Convert DB product to NormalizedProduct context for the AI
  const productContext = {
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
      const response = await admin.graphql(
        `query {
          product(id: "${product.shopifyProductId}") {
            images(first: 10) {
              edges {
                node {
                  id
                  url
                }
              }
            }
          }
        }`
      );
      const data = await response.json();
      const productImages = data.data?.product?.images?.edges.map((e: any) => e.node) || [];
      const targetIds = JSON.parse(issue.originalValue || "[]");
      if (targetIds.length > 0) {
        productContext.images = productImages.filter((img: any) => targetIds.includes(img.id));
      } else {
        productContext.images = productImages;
      }
    } catch (e) {
      console.error("Failed to fetch product images for AI vision context", e);
    }
  }

  // 2. Call Gemini Service
  const aiService = new GeminiService(process.env.GEMINI_API_KEY || "");
  
  try {
    const aiResponse = await aiService.generateFix(issue.field, issue.message, productContext as any);

    // 3. Save Recommendation to DB
    await prisma.productRecommendation.create({
      data: {
        issueId: issue.id,
        suggestedValue: aiResponse.suggestedValue,
        aiConfidence: aiResponse.confidence,
        status: "PENDING"
      }
    });

    return json({ success: true, generated: true });
  } catch (error: any) {
    return json({ error: error.message }, { status: 500 });
  }
};

const formatFieldName = (field: string) => {
  if (!field) return "Unknown Field";
  return field.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
};

const getSeverityIcon = (severity: string) => {
  switch (severity) {
    case "CRITICAL": return <Icon source={AlertCircleIcon} tone="critical" />;
    case "WARNING": return <Icon source={AlertTriangleIcon} tone="warning" />;
    default: return <Icon source={InfoIcon} tone="info" />;
  }
};

const getDetailedExplanation = (field: string) => {
  switch (field) {
    case "seo_title": return "The SEO title is the primary text that appears in search engine results. An optimized title improves your store's visibility and click-through rates on Google.";
    case "seo_description": return "A compelling SEO description encourages shoppers to click on your link in search results. It should clearly describe the product and include relevant keywords.";
    case "description": return "Product descriptions provide essential details to your customers. A well-written description builds trust, answers questions, and significantly increases conversion rates.";
    case "media": return "High-quality images and media are crucial for online sales. Customers rely on visuals to understand the product since they cannot interact with it physically.";
    case "tags": return "Tags help organize your products into collections and improve your store's internal search functionality, making it easier for customers to find what they want.";
    case "vendor": return "Specifying a vendor helps with inventory management and allows customers to filter products by their favorite brands.";
    case "metafields": return "Metafields store extra specifications (like materials, care instructions, or dimensions) that provide a richer shopping experience and help customers make informed decisions.";
    default: return `Optimizing the ${field} field ensures your product meets Shopify's best practices for maximum visibility and sales.`;
  }
};

function IssueCard({ issue, shopifyProductId }: { issue: any, shopifyProductId: string }) {
  const [open, setOpen] = useState(false);
  const handleToggle = useCallback(() => setOpen((open) => !open), []);
  const fetcher = useFetcher<any>();

  const recommendation = issue.recommendations?.[0];
  const isGenerating = fetcher.state === "submitting" && fetcher.formData?.get("issueId") === issue.id && fetcher.formData?.get("intent") === "generate";
  const isApplying = fetcher.state === "submitting" && fetcher.formData?.get("issueId") === issue.id && fetcher.formData?.get("intent") === "applyFix";
  const isResolved = issue.status === "RESOLVED";

  const getBackground = () => {
    if (isResolved) return "bg-surface-success";
    if (issue.severity === "CRITICAL") return "bg-surface-critical";
    if (issue.severity === "WARNING") return "bg-surface-warning";
    return "bg-surface-secondary";
  };

  return (
    <Card background={getBackground()} padding="500">
      <InlineStack gap="300" blockAlign="start" wrap={false}>
        <Box paddingBlockStart="025">
          {isResolved ? <Icon source={CheckIcon} tone="success" /> : getSeverityIcon(issue.severity)}
        </Box>
        <BlockStack gap="100">
          <Text as="p" variant="headingSm">
            {isResolved ? `Fixed ${formatFieldName(issue.field)}` : `Field: ${formatFieldName(issue.field)}`}
          </Text>
          <Text as="p" variant="bodyMd" tone={isResolved ? "subdued" : "base"}>
            {isResolved ? "This issue has been resolved automatically." : issue.message}
          </Text>
          
          {fetcher.data?.error && (
            <Box paddingBlockStart="200">
              <Text as="p" variant="bodyMd" tone="critical">
                Error: {fetcher.data.error}
              </Text>
            </Box>
          )}

          {recommendation && !isResolved && (
            <Box paddingBlockStart="200">
              <Text as="p" variant="bodyMd" tone="success">
                <strong>AI Suggestion ({recommendation.aiConfidence}% match):</strong> {recommendation.suggestedValue}
              </Text>
            </Box>
          )}
          
          <Box paddingBlockStart="200">
            <Button variant="plain" onClick={handleToggle} icon={InfoIcon}>
              {open ? "Hide explanation" : "Why it matters"}
            </Button>
            <Collapsible open={open} id={`collapsible-${issue.id}`} transition={{ duration: "150ms", timingFunction: "ease-in-out" }}>
              <Box paddingBlockStart="200">
                <Text as="p" variant="bodySm" tone="subdued">
                  {getDetailedExplanation(issue.field)}
                </Text>
              </Box>
            </Collapsible>
          </Box>
        </BlockStack>

        <Box paddingInlineStart="auto">
          {!["seo_title", "seo_description", "description", "vendor", "product_type", "metafields", "image_alt_text"].includes(issue.field) ? (
            <Button size="large" url={`shopify:admin/products/${shopifyProductId.replace('gid://shopify/Product/', '')}`} target="_blank">Fix in Shopify</Button>
          ) : !recommendation && !isResolved ? (
            <fetcher.Form method="post">
              <input type="hidden" name="intent" value="generate" />
              <input type="hidden" name="issueId" value={issue.id} />
              <Button size="large" submit loading={isGenerating} icon={StarIcon}>Auto-Fix</Button>
            </fetcher.Form>
          ) : !isResolved ? (
            <fetcher.Form method="post">
              <input type="hidden" name="intent" value="applyFix" />
              <input type="hidden" name="issueId" value={issue.id} />
              <input type="hidden" name="recommendationId" value={recommendation.id} />
              <Button size="large" tone="success" submit loading={isApplying}>Apply Fix to Shopify</Button>
            </fetcher.Form>
          ) : (
            <Badge tone="success">Resolved</Badge>
          )}
        </Box>
      </InlineStack>
    </Card>
  );
}

export default function ProductDetail() {
  const { product, analysis, issues } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  const criticalIssues = issues.filter((i: any) => i.severity === "CRITICAL" && i.status !== "RESOLVED");
  const warnings = issues.filter((i: any) => i.severity === "WARNING" && i.status !== "RESOLVED");
  const recommendations = issues.filter((i: any) => i.severity === "RECOMMENDATION" && i.status !== "RESOLVED");

  let fieldStatuses: Record<string, { status: string, message: string }> = {};
  if (analysis.fieldStatuses) {
    try {
      fieldStatuses = JSON.parse(analysis.fieldStatuses);
    } catch (e) {}
  }

  let displayScoreOverall = analysis.scoreOverall || 0;
  let displayScoreSeo = analysis.scoreSeo || 0;
  let displayScoreContent = analysis.scoreContent || 0;
  let displayScoreAttributes = analysis.scoreAttributes || 0;
  let displayScoreImages = analysis.scoreImages || 0;

  // Dynamically patch the UI for already resolved issues
  issues.forEach((issue: any) => {
    if (issue.status === "RESOLVED") {
      if (fieldStatuses[issue.field]) {
        fieldStatuses[issue.field] = { status: "AVAILABLE", message: "Fixed via Auto-Fix" };
      }
    }
  });

  const pendingCount = issues.filter((i: any) => i.status !== "RESOLVED").length;
  const getStatusIcon = (status: string) => {
    switch(status) {
      case "AVAILABLE": return <Icon source={CheckIcon} tone="success" />;
      case "MISSING": return <Icon source={AlertCircleIcon} tone="critical" />;
      case "NEEDS_OPTIMIZATION": return <Icon source={AlertTriangleIcon} tone="warning" />;
      case "NOT_NECESSARY": return <Icon source={MinusIcon} tone="subdued" />;
      default: return <Icon source={InfoIcon} tone="info" />;
    }
  };

  const getStatusTone = (status: string) => {
    switch(status) {
      case "AVAILABLE": return "success";
      case "MISSING": return "critical";
      case "NEEDS_OPTIMIZATION": return "warning";
      case "NOT_NECESSARY": return "new";
      default: return "info";
    }
  };

  return (
    <Page
      backAction={{ content: "Dashboard", onAction: () => navigate("/app") }}
      title={product.title}
      titleMetadata={<Badge tone={displayScoreOverall > 85 ? "success" : displayScoreOverall > 50 ? "warning" : "critical"}>Score: {displayScoreOverall}/100</Badge>}
      primaryAction={{ 
        content: "Generate All Fixes", 
        icon: StarIcon,
        disabled: true
      }}
      secondaryActions={[{ content: "View in Shopify", url: `shopify:admin/products/${product.shopifyProductId.replace('gid://shopify/Product/', '')}`, target: "_blank" }]}
    >
      <BlockStack gap="500">
        
        {/* Top Hero Section */}
        <Layout>
          <Layout.Section>
            <Card padding="500">
              <InlineStack align="space-between" blockAlign="center">
                <BlockStack gap="200">
                  <Text as="h2" variant="headingLg">Overall Health Score</Text>
                  <Text as="p" variant="bodyMd" tone="subdued">Last analyzed: {String(analysis.analyzedAt).split('T')[0]}</Text>
                </BlockStack>
                <Box minWidth="150px">
                  <BlockStack gap="100" inlineAlign="end">
                    <Text as="h1" variant="heading3xl" tone={displayScoreOverall === 100 ? "success" : displayScoreOverall > 50 ? "caution" : "critical"}>
                      {displayScoreOverall}
                    </Text>
                    <ProgressBar progress={displayScoreOverall} size="small" tone={displayScoreOverall === 100 ? "success" : displayScoreOverall > 50 ? "highlight" : "critical"} />
                  </BlockStack>
                </Box>
              </InlineStack>
            </Card>
          </Layout.Section>
        </Layout>

        <Layout>
          {/* Main Column: Actionable Fixes */}
          <Layout.Section variant="twoThirds">
            <Card padding="500">
              <BlockStack gap="500">
                <InlineStack align="space-between" blockAlign="center">
                  <Text as="h2" variant="headingLg">Actionable Fixes</Text>
                  <Badge tone="info">{issues.filter((i: any) => i.status !== "RESOLVED").length} Pending</Badge>
                </InlineStack>
                
                {issues.length === 0 ? (
                  <EmptyState
                    heading="Product is perfectly optimized!"
                    action={{ content: "Return to Dashboard", onAction: () => navigate('/app') }}
                    image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                  >
                    <p>No issues were detected during the last scan. Great job!</p>
                  </EmptyState>
                ) : (
                  <BlockStack gap="500">
                    {criticalIssues.length > 0 && (
                      <BlockStack gap="300">
                        <Text as="h3" variant="headingMd" tone="critical">Critical Action Required</Text>
                        {criticalIssues.map((issue: any) => <IssueCard key={issue.id} issue={issue} shopifyProductId={product.shopifyProductId} />)}
                      </BlockStack>
                    )}

                    {warnings.length > 0 && (
                      <BlockStack gap="300">
                        <Text as="h3" variant="headingMd" tone="caution">Warnings</Text>
                        {warnings.map((issue: any) => <IssueCard key={issue.id} issue={issue} shopifyProductId={product.shopifyProductId} />)}
                      </BlockStack>
                    )}

                    {recommendations.length > 0 && (
                      <BlockStack gap="300">
                        <Text as="h3" variant="headingMd" tone="subdued">Recommendations</Text>
                        {recommendations.map((issue: any) => <IssueCard key={issue.id} issue={issue} shopifyProductId={product.shopifyProductId} />)}
                      </BlockStack>
                    )}
                  </BlockStack>
                )}
              </BlockStack>
            </Card>
          </Layout.Section>

          {/* Side Column: Score Breakdown & Report */}
          <Layout.Section variant="oneThird">
            <BlockStack gap="500">
              <Card padding="500">
                <BlockStack gap="400">
                  <Text as="h3" variant="headingMd">Score Breakdown</Text>
                  <Divider />
                  
                  <Box>
                    <InlineStack align="space-between">
                      <Text as="p" variant="bodyMd">Content</Text>
                      <Text as="p" variant="bodyMd" fontWeight="bold">{displayScoreContent}/100</Text>
                    </InlineStack>
                    <Box paddingBlockStart="100">
                      <ProgressBar progress={displayScoreContent} size="small" tone={displayScoreContent === 100 ? "success" : "critical"} />
                    </Box>
                  </Box>

                  <Box>
                    <InlineStack align="space-between">
                      <Text as="p" variant="bodyMd">Images</Text>
                      <Text as="p" variant="bodyMd" fontWeight="bold">{displayScoreImages}/100</Text>
                    </InlineStack>
                    <Box paddingBlockStart="100">
                      <ProgressBar progress={displayScoreImages} size="small" tone={displayScoreImages === 100 ? "success" : "critical"} />
                    </Box>
                  </Box>

                  <Box>
                    <InlineStack align="space-between">
                      <Text as="p" variant="bodyMd">SEO</Text>
                      <Text as="p" variant="bodyMd" fontWeight="bold">{displayScoreSeo}/100</Text>
                    </InlineStack>
                    <Box paddingBlockStart="100">
                      <ProgressBar progress={displayScoreSeo} size="small" tone={displayScoreSeo === 100 ? "success" : "critical"} />
                    </Box>
                  </Box>

                  <Box>
                    <InlineStack align="space-between">
                      <Text as="p" variant="bodyMd">Attributes</Text>
                      <Text as="p" variant="bodyMd" fontWeight="bold">{displayScoreAttributes}/100</Text>
                    </InlineStack>
                    <Box paddingBlockStart="100">
                      <ProgressBar progress={displayScoreAttributes} size="small" tone={displayScoreAttributes === 100 ? "success" : "critical"} />
                    </Box>
                  </Box>
                </BlockStack>
              </Card>

              {Object.keys(fieldStatuses).length > 0 && (
                <Card padding="0">
                  <Box padding="500">
                    <BlockStack gap="400">
                      <Text as="h3" variant="headingMd">Completeness Report</Text>
                      <Divider />
                      <BlockStack gap="300">
                        {Object.entries(fieldStatuses).map(([key, data]) => (
                          <InlineStack key={key} align="space-between" blockAlign="center" wrap={false}>
                            <BlockStack gap="050">
                              <InlineStack align="start" gap="200" blockAlign="center">
                                <Text as="p" variant="bodyMd" fontWeight="bold">{formatFieldName(key)}</Text>
                                <Badge tone={getStatusTone(data.status) as any}>
                                  {data.status.replace('_', ' ')}
                                </Badge>
                              </InlineStack>
                            </BlockStack>
                            <Box paddingInlineStart="auto">
                              {getStatusIcon(data.status)}
                            </Box>
                          </InlineStack>
                        ))}
                      </BlockStack>
                    </BlockStack>
                  </Box>
                </Card>
              )}
            </BlockStack>
          </Layout.Section>
        </Layout>
        
        {/* Footer Padding */}
        <Box paddingBlockEnd="800" />
      </BlockStack>
    </Page>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const navigate = useNavigate();

  let errorMessage = "An unexpected error occurred.";
  if (isRouteErrorResponse(error)) {
    errorMessage = `${error.status} ${error.statusText}: ${error.data}`;
  } else if (error instanceof Error) {
    errorMessage = error.message;
  }

  return (
    <Page title="Product Not Found" backAction={{ content: "Dashboard", onAction: () => navigate('/app') }}>
      <Layout>
        <Layout.Section>
          <Card>
            <EmptyState
              heading="Product Error"
              action={{
                content: 'Return to Dashboard',
                onAction: () => navigate('/app'),
              }}
              image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-errors.png"
            >
              <p>We couldn't load the health analysis for this product. It may have been deleted or the AI engine encountered an issue.</p>
              <Box paddingBlockStart="400">
                <Text as="p" variant="bodySm" tone="critical">
                  {errorMessage}
                </Text>
              </Box>
            </EmptyState>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
