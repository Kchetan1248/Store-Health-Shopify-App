import type { LoaderFunctionArgs, ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useFetcher, useNavigate, useRouteError, isRouteErrorResponse, useRevalidator } from "@remix-run/react";
import { useEffect, useState, useCallback } from "react";
import {
  Page,
  Layout,
  Text,
  Card,
  BlockStack,
  InlineStack,
  Badge,
  IndexTable,
  useIndexResourceState,
  ProgressBar,
  Box,
  Button,
  EmptyState,
  Banner,
  Tabs,
  Link
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { enqueueJob } from "../services/engine/queue.service";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  
  const store = await prisma.store.upsert({
    where: { shop: session.shop },
    update: {},
    create: { shop: session.shop, accessToken: session.accessToken },
  });

  // Aggregate Metrics from Prisma
  const totalProducts = await prisma.product.count({ where: { storeId: store.id } });
  
  const products = await prisma.product.findMany({
    where: { storeId: store.id },
    include: {
      analyses: {
        orderBy: { analyzedAt: 'desc' },
        take: 1,
        include: { issues: true }
      }
    }
  });

  const analyses = products.flatMap(p => 
    p.analyses.map(a => ({ ...a, product: p }))
  );

  let overallScoreSum = 0;
  let criticalIssues = 0;
  let needsAttention = 0;
  let healthy = 0;

  const tableData = analyses.map(a => {
    overallScoreSum += a.scoreOverall;
    
    let status = "Healthy";
    const pendingIssues = a.issues.filter((i: any) => i.status !== "RESOLVED");
    const criticalCount = pendingIssues.filter((i: any) => i.severity === "CRITICAL").length;
    
    if (criticalCount > 0) {
      status = "Critical";
      criticalIssues++;
    } else if (a.scoreOverall < 85 || pendingIssues.length > 0) {
      status = "Needs Attention";
      needsAttention++;
    } else {
      healthy++;
    }

    return {
      id: a.product.shopifyProductId,
      title: a.product.title,
      status,
      score: a.scoreOverall,
      issuesCount: pendingIssues.length
    };
  });

  const averageScore = totalProducts > 0 && analyses.length > 0 
    ? Math.round(overallScoreSum / analyses.length) 
    : 0;

  // Fetch any active scanning job
  const activeJob = await prisma.job.findFirst({
    where: { 
      storeId: store.id,
      type: "FULL_CATALOG_SCAN",
      status: { in: ["PENDING", "PROCESSING"] }
    },
    orderBy: { createdAt: "desc" }
  });

  return json({
    isSynced: totalProducts > 0,
    metrics: {
      overallScore: averageScore,
      totalProducts,
      criticalIssues,
      needsAttention,
      healthy,
    },
    products: tableData,
    activeJob
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const formData = await request.formData();
  
  const store = await prisma.store.findUnique({ where: { shop: session.shop } });
  if (!store) return json({ success: false, error: "Store not found" });

  if (formData.get("intent") === "scan") {
    // 1. Check if a job is already running
    const existingJob = await prisma.job.findFirst({
      where: { 
        storeId: store.id,
        type: "FULL_CATALOG_SCAN",
        status: { in: ["PENDING", "PROCESSING"] }
      }
    });

    if (!existingJob) {
      // Fetch up to 250 real products using authenticated admin context
      try {
        const response = await admin.graphql(
          `#graphql
          query {
            products(first: 250) {
              edges {
                node {
                  id
                  title
                  status
                  descriptionHtml
                  vendor
                  productType
                  tags
                  seo {
                    title
                    description
                  }
                  images(first: 5) {
                    edges {
                      node {
                        id
                        altText
                        url
                      }
                    }
                  }
                  metafields(first: 5) {
                    edges {
                      node {
                        id
                        namespace
                        key
                        value
                      }
                    }
                  }
                }
              }
            }
          }`
        );
        const { data } = await response.json();
        const shopifyProducts = data.products.edges.map((e: any) => e.node);
        
        // 2. Enqueue the background job with payload
        await enqueueJob(store.id, "FULL_CATALOG_SCAN", JSON.stringify(shopifyProducts));
      } catch (err: any) {
        // If the error is a Response (e.g. 401 Unauthorized from Shopify API), we MUST re-throw it 
        // so Remix and App Bridge can trigger the OAuth re-authentication flow.
        if (err instanceof Response) {
          throw err;
        }

        console.error("Failed to fetch products for scan:", err);
        if (err.message && err.message.includes("Access denied")) {
            return json({ success: false, error: "Shopify API Error: Access Denied. Your app needs 'read_products' permissions. To fix this: Go to Shopify Admin Settings -> Apps -> Uninstall the app, then restart your terminal and open it again to get the new permissions." });
        }
        return json({ success: false, error: "An internal error occurred: " + (err.stack || err.message || JSON.stringify(err)) });
      }
    }
    return json({ success: true });
  }

  if (formData.get("intent") === "bulkAutoFix") {
    const productIdsStr = formData.get("productIds") as string;
    if (productIdsStr) {
      const productIds = JSON.parse(productIdsStr);
      // Enqueue a bulk fix job with the array of product IDs
      await enqueueJob(store.id, "BULK_AI_FIX", JSON.stringify({ productIds }));
    }
    return json({ success: true });
  }

  if (formData.get("intent") === "deleteProduct") {
    const productId = formData.get("productId") as string;
    if (productId) {
      await prisma.product.delete({
        where: {
          storeId_shopifyProductId: {
            storeId: store.id,
            shopifyProductId: productId,
          }
        }
      });
    }
    return json({ success: true });
  }

  if (formData.get("intent") === "bulkDelete") {
    const productIdsStr = formData.get("productIds") as string;
    if (productIdsStr) {
      const productIds = JSON.parse(productIdsStr) as string[];
      await prisma.product.deleteMany({
        where: {
          storeId: store.id,
          shopifyProductId: { in: productIds }
        }
      });
    }
    return json({ success: true });
  }

  return json({ success: false });
};

type ActionData = {
  success: boolean;
  error?: string;
};

export default function Dashboard() {
  const { isSynced, metrics, products, activeJob } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const fetcher = useFetcher<ActionData>();
  const revalidator = useRevalidator();

  // Poll the server every 2 seconds if a job is running
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (activeJob) {
      interval = setInterval(() => {
        if (revalidator.state === "idle") {
          revalidator.revalidate();
        }
      }, 2000);
    }
    return () => clearInterval(interval);
  }, [activeJob, revalidator]);

  const handleScan = () => {
    fetcher.submit({ intent: "scan" }, { method: "post" });
  };

  const [selectedTabIndex, setSelectedTabIndex] = useState(0);

  const handleTabChange = useCallback(
    (selectedTabIndex: number) => setSelectedTabIndex(selectedTabIndex),
    [],
  );

  const tabs = [
    { id: 'all', content: 'All Products' },
    { id: 'critical', content: 'Critical' },
    { id: 'needs-attention', content: 'Needs Attention' },
    { id: 'perfect', content: 'Perfect' },
  ];

  const filteredProducts = products.filter(product => {
    if (selectedTabIndex === 1) return product.status === 'Critical';
    if (selectedTabIndex === 2) return product.status === 'Needs Attention';
    if (selectedTabIndex === 3) return product.score === 100; // Perfect
    return true; // All
  });

  const {selectedResources, allResourcesSelected, handleSelectionChange} =
    useIndexResourceState(filteredProducts);

  const promotedBulkActions = [
    {
      content: 'Compare Selected',
      disabled: selectedResources.length !== 2,
      onAction: () => {
        navigate(`/app/compare?ids=${selectedResources.join(',')}`);
      },
    },
    {
      content: 'Delete Selected',
      onAction: () => {
        const formData = new FormData();
        formData.append("intent", "bulkDelete");
        formData.append("productIds", JSON.stringify(selectedResources));
        fetcher.submit(formData, { method: "post" });
      },
    },
    {
      content: 'Auto-Fix Selected Products',
      onAction: () => {
        navigate(`/app/bulk-fix?ids=${selectedResources.map((id: string) => id.replace('gid://shopify/Product/', '')).join(',')}`);
      },
    },
  ];

  const rowMarkup = filteredProducts.map(
    ({id, title, status, score, issuesCount}, index) => (
      <IndexTable.Row
        id={id}
        key={id}
        selected={selectedResources.includes(id)}
        position={index}
      >
        <IndexTable.Cell>
          <div 
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/app/product/${id.replace('gid://shopify/Product/', '')}`);
            }}
            style={{ cursor: 'pointer' }}
          >
            <Text variant="bodyMd" fontWeight="bold" as="span">{title}</Text>
          </div>
        </IndexTable.Cell>
        <IndexTable.Cell>
          {status === 'Critical' && <Badge tone="critical">Critical</Badge>}
          {status === 'Needs Attention' && <Badge tone="warning">Needs Attention</Badge>}
          {status === 'Healthy' && <Badge tone="success">Healthy</Badge>}
        </IndexTable.Cell>
        <IndexTable.Cell>
          <InlineStack gap="200" align="start" blockAlign="center">
            <Box width="100px">
              <ProgressBar progress={score} tone={score < 50 ? 'critical' : score < 85 ? 'highlight' : 'success'} size="small" />
            </Box>
            <Text as="span" variant="bodySm">{score}/100</Text>
          </InlineStack>
        </IndexTable.Cell>
        <IndexTable.Cell>
          <Text as="span" variant="bodyMd">{issuesCount > 0 ? `${issuesCount} issues` : 'None'}</Text>
        </IndexTable.Cell>
        <IndexTable.Cell>
          <InlineStack gap="200" align="start" blockAlign="center">
            <Button variant="plain" onClick={() => navigate(`/app/product/${id.replace('gid://shopify/Product/', '')}`)}>
              View Details
            </Button>
          </InlineStack>
        </IndexTable.Cell>
      </IndexTable.Row>
    ),
  );

  return (
    <Page
      fullWidth
      title="Catalog Guardian"
      primaryAction={{
        content: "Scan Catalog Now",
        onAction: handleScan,
        disabled: !!activeJob || fetcher.state !== "idle"
      }}
    >
      {!isSynced && !activeJob ? (
        <BlockStack gap="500">
          {fetcher.data?.error && (
            <Banner tone="critical" title="Scan Failed">
              <p>{fetcher.data.error}</p>
            </Banner>
          )}
          <Card>
            <EmptyState
              heading="Analyze your catalog health"
              action={{
                content: fetcher.state !== "idle" ? 'Scanning...' : 'Scan Catalog Now',
                onAction: handleScan,
                loading: fetcher.state !== "idle"
              }}
              image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
            >
              <p>Connect your Shopify products to our AI engine to instantly detect missing data, bad SEO, and incomplete descriptions.</p>
            </EmptyState>
          </Card>
        </BlockStack>
      ) : (
        <BlockStack gap="500">
          {activeJob && (
            <Layout>
              <Layout.Section>
                <Banner tone="info" title="Scanning Catalog in Background">
                  <BlockStack gap="200">
                    <Text as="p" variant="bodyMd">
                      The AI is currently analyzing your products for SEO, content, and missing metadata. You can leave this page.
                    </Text>
                    <ProgressBar progress={activeJob.progress} size="small" tone="primary" />
                    <Text as="p" variant="bodySm" tone="subdued">{activeJob.progress}% Complete</Text>
                  </BlockStack>
                </Banner>
              </Layout.Section>
            </Layout>
          )}

          {/* Header / Main Score */}
          <Layout>
            <Layout.Section>
              <Card>
                <BlockStack gap="400">
                  <Text as="h2" variant="headingLg">
                    Store Health Score: {metrics.overallScore}/100
                  </Text>
                  <ProgressBar progress={metrics.overallScore} tone="primary" />
                  <InlineStack gap="400">
                    <Box>
                      <Text as="p" variant="bodySm" tone="subdued">Total Analyzed Products</Text>
                      <Text as="h3" variant="headingMd">{metrics.totalProducts}</Text>
                    </Box>
                    <Box>
                      <Text as="p" variant="bodySm" tone="critical">Critical</Text>
                      <Text as="h3" variant="headingMd">{metrics.criticalIssues}</Text>
                    </Box>
                    <Box>
                      <Text as="p" variant="bodySm" tone="caution">Needs Attention</Text>
                      <Text as="h3" variant="headingMd">{metrics.needsAttention}</Text>
                    </Box>
                    <Box>
                      <Text as="p" variant="bodySm" tone="success">Healthy</Text>
                      <Text as="h3" variant="headingMd">{metrics.healthy}</Text>
                    </Box>
                  </InlineStack>
                </BlockStack>
              </Card>
            </Layout.Section>
          </Layout>

          {/* Product Table */}
          <Layout>
            <Layout.Section>
              <Card padding="0">
                <Box padding="400">
                  <Text as="h3" variant="headingMd">Product Health Report</Text>
                </Box>
                <Tabs tabs={tabs} selected={selectedTabIndex} onSelect={handleTabChange} />
                <IndexTable
                  resourceName={{ singular: 'product', plural: 'products' }}
                  itemCount={filteredProducts.length}
                  selectedItemsCount={
                    allResourcesSelected ? 'All' : selectedResources.length
                  }
                  onSelectionChange={handleSelectionChange}
                  promotedBulkActions={promotedBulkActions}
                  headings={[
                    {title: 'Product'},
                    {title: 'Status'},
                    {title: 'Health Score'},
                    {title: 'Issues'},
                    {title: 'Actions'},
                  ]}
                >
                  {rowMarkup}
                </IndexTable>
                <Box padding="400" background="bg-surface-secondary">
                  <Text as="p" variant="bodySm" tone="subdued" alignment="center">
                    Learn more about Store Health Pro scoring and optimization
                  </Text>
                </Box>
              </Card>
            </Layout.Section>
          </Layout>
        </BlockStack>
      )}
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
    <Page title="Catalog Guardian">
      <Layout>
        <Layout.Section>
          <Card>
            <EmptyState
              heading="Something went wrong"
              action={{
                content: 'Return to Dashboard',
                onAction: () => navigate('/app'),
              }}
              image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-errors.png"
            >
              <p>The AI Engine encountered a problem while loading your catalog data.</p>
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
