import { LoaderFunctionArgs, json } from "@remix-run/node";
import { useLoaderData, useNavigate } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  Text,
  Badge,
  InlineStack,
  Icon,
  Box,
  Divider,
} from "@shopify/polaris";
import { InfoIcon, AlertTriangleIcon, AlertCircleIcon, CheckIcon, MinusIcon } from "@shopify/polaris-icons";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const ids = url.searchParams.get("ids")?.split(",") || [];

  if (ids.length !== 2) {
    throw new Response("Exactly two products must be selected for comparison", { status: 400 });
  }

  const store = await prisma.store.findUnique({ where: { shop: session.shop } });
  if (!store) throw new Response("Store Not Found", { status: 404 });

  const products = await prisma.product.findMany({
    where: {
      storeId: store.id,
      shopifyProductId: { in: ids },
    },
    include: {
      analyses: {
        orderBy: { analyzedAt: "desc" },
        take: 1,
      },
    },
  });

  if (products.length !== 2) {
    throw new Response("Products not found", { status: 404 });
  }

  return json({ products });
};

export default function CompareProducts() {
  const { products } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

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

  const formatFieldName = (field: string) => {
    if (!field) return "Unknown Field";
    return field.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
  };

  return (
    <Page
      backAction={{ content: "Dashboard", onAction: () => navigate("/app") }}
      title="Product Comparison"
      subtitle="Compare completeness reports side by side"
    >
      <Layout>
        {products.map((product) => {
          const analysis = product.analyses[0];
          let fieldStatuses: Record<string, { status: string, message: string }> = {};
          if (analysis?.fieldStatuses) {
            try {
              fieldStatuses = JSON.parse(analysis.fieldStatuses);
            } catch (e) {
              console.error("Failed to parse field statuses", e);
            }
          }

          return (
            <Layout.Section variant="oneHalf" key={product.id}>
              <BlockStack gap="400">
                {/* Product Header Card */}
                <Card padding="400">
                  <BlockStack gap="200">
                    <InlineStack align="space-between">
                      <Text as="h2" variant="headingMd">{product.title}</Text>
                      <Badge tone={analysis.scoreOverall > 85 ? "success" : analysis.scoreOverall > 50 ? "warning" : "critical"}>
                        Health: {analysis.scoreOverall}/100
                      </Badge>
                    </InlineStack>
                    <Text as="p" variant="bodySm" tone="subdued">ID: {product.shopifyProductId.split('/').pop()}</Text>
                  </BlockStack>
                </Card>

                {/* Completeness Report Card */}
                <Card padding="0">
                  <Box padding="400">
                    <BlockStack gap="400">
                      <Text as="h3" variant="headingSm">Completeness Report</Text>
                      <BlockStack gap="300">
                        {Object.entries(fieldStatuses).map(([key, data]) => (
                          <Card key={key} background="bg-surface-secondary">
                            <InlineStack gap="300" blockAlign="center" wrap={false}>
                              {getStatusIcon(data.status)}
                              <BlockStack gap="100">
                                <InlineStack align="start" gap="200" blockAlign="center">
                                  <Text as="p" variant="bodyMd" fontWeight="bold">{formatFieldName(key)}</Text>
                                  <Badge tone={getStatusTone(data.status) as any}>
                                    {data.status.replace('_', ' ')}
                                  </Badge>
                                </InlineStack>
                                <Text as="p" variant="bodySm" tone={data.status === 'NOT_NECESSARY' ? 'subdued' : 'base'}>
                                  {data.message}
                                </Text>
                              </BlockStack>
                            </InlineStack>
                          </Card>
                        ))}
                      </BlockStack>
                    </BlockStack>
                  </Box>
                </Card>
                <Box paddingBlockEnd="800" />
              </BlockStack>
            </Layout.Section>
          );
        })}
      </Layout>
    </Page>
  );
}
