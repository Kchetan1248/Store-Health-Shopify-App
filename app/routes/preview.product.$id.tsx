import { LoaderFunctionArgs, json } from "@remix-run/node";
import { useLoaderData, useNavigate } from "@remix-run/react";
import {
  AppProvider,
  Page,
  Layout,
  Card,
  BlockStack,
  Text,
  Badge,
  ProgressBar,
  InlineStack,
  Box,
  List,
  Button,
  Icon,
  Divider
} from "@shopify/polaris";
import { InfoIcon, AlertTriangleIcon, AlertCircleIcon } from "@shopify/polaris-icons";
import polarisTranslations from "@shopify/polaris/locales/en.json";

export const loader = async ({ params }: LoaderFunctionArgs) => {
  // Mock data for local preview without Shopify Auth
  return json({
    product: {
      shopifyProductId: `gid://shopify/Product/${params.id}`,
      title: "Wooden Dining Table",
      status: "ACTIVE",
    },
    analysis: {
      scoreOverall: 45,
      scoreContent: 0,
      scoreImages: 100,
      scoreSeo: 60,
      scoreAttributes: 85,
      analyzedAt: new Date().toISOString(),
    },
    issues: [
      { id: "1", field: "description", message: "Product is completely missing a description.", severity: "CRITICAL" },
      { id: "2", field: "seo.title", message: "Missing explicit SEO title.", severity: "WARNING" },
      { id: "3", field: "productType", message: "Product type is missing. This helps with catalog organization.", severity: "RECOMMENDATION" }
    ]
  });
};

export default function PreviewProductDetail() {
  const { product, analysis, issues } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case "CRITICAL":
        return <Icon source={AlertCircleIcon} tone="critical" />;
      case "WARNING":
        return <Icon source={AlertTriangleIcon} tone="warning" />;
      default:
        return <Icon source={InfoIcon} tone="info" />;
    }
  };

  const criticalIssues = issues.filter((i) => i.severity === "CRITICAL");
  const warnings = issues.filter((i) => i.severity === "WARNING");
  const recommendations = issues.filter((i) => i.severity === "RECOMMENDATION");

  return (
    <AppProvider i18n={polarisTranslations}>
      <Page
        backAction={{ content: "Preview Dashboard", onAction: () => navigate("/preview") }}
        title={`${product.title} (Preview)`}
        titleMetadata={<Badge tone="critical">Health: {analysis.scoreOverall}/100</Badge>}
        primaryAction={{ content: "Generate AI Fixes", disabled: true }}
      >
        <Layout>
          {/* Left Column: Score Breakdown */}
          <Layout.Section variant="oneThird">
            <BlockStack gap="500">
              <Card>
                <BlockStack gap="400">
                  <Text as="h3" variant="headingMd">Score Breakdown</Text>
                  
                  <Box>
                    <InlineStack align="space-between">
                      <Text as="p" variant="bodyMd">Content</Text>
                      <Text as="p" variant="bodyMd" fontWeight="bold">{analysis.scoreContent}/100</Text>
                    </InlineStack>
                    <ProgressBar progress={analysis.scoreContent} size="small" tone={analysis.scoreContent === 100 ? "success" : "critical"} />
                  </Box>

                  <Box>
                    <InlineStack align="space-between">
                      <Text as="p" variant="bodyMd">Images</Text>
                      <Text as="p" variant="bodyMd" fontWeight="bold">{analysis.scoreImages}/100</Text>
                    </InlineStack>
                    <ProgressBar progress={analysis.scoreImages} size="small" tone={analysis.scoreImages === 100 ? "success" : "critical"} />
                  </Box>

                  <Box>
                    <InlineStack align="space-between">
                      <Text as="p" variant="bodyMd">SEO</Text>
                      <Text as="p" variant="bodyMd" fontWeight="bold">{analysis.scoreSeo}/100</Text>
                    </InlineStack>
                    <ProgressBar progress={analysis.scoreSeo} size="small" tone={analysis.scoreSeo === 100 ? "success" : "critical"} />
                  </Box>

                  <Box>
                    <InlineStack align="space-between">
                      <Text as="p" variant="bodyMd">Attributes</Text>
                      <Text as="p" variant="bodyMd" fontWeight="bold">{analysis.scoreAttributes}/100</Text>
                    </InlineStack>
                    <ProgressBar progress={analysis.scoreAttributes} size="small" tone={analysis.scoreAttributes === 100 ? "success" : "critical"} />
                  </Box>
                </BlockStack>
              </Card>

              <Card>
                <BlockStack gap="200">
                  <Text as="h3" variant="headingMd">Product Information</Text>
                  <List type="bullet">
                    <List.Item>ID: {product.shopifyProductId.split('/').pop()}</List.Item>
                    <List.Item>Status: {product.status}</List.Item>
                    <List.Item>Last Analyzed: {new Date(analysis.analyzedAt).toLocaleDateString()}</List.Item>
                  </List>
                </BlockStack>
              </Card>
            </BlockStack>
          </Layout.Section>

          {/* Right Column: Detected Issues */}
          <Layout.Section>
            <Card padding="0">
              <Box padding="400">
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">Detected Issues ({issues.length})</Text>
                  
                  <BlockStack gap="400">
                    {criticalIssues.length > 0 && (
                      <BlockStack gap="200">
                        <Text as="h3" variant="headingSm" tone="critical">Critical Action Required</Text>
                        {criticalIssues.map(issue => (
                          <Card key={issue.id} background="bg-surface-critical">
                            <InlineStack gap="300" blockAlign="center" wrap={false}>
                              {getSeverityIcon(issue.severity)}
                              <BlockStack gap="100">
                                <Text as="p" variant="bodyMd" fontWeight="bold">Missing {issue.field}</Text>
                                <Text as="p" variant="bodySm">{issue.message}</Text>
                              </BlockStack>
                              <Box paddingInlineStart="auto">
                                <Button size="micro" disabled>Auto-Fix (Coming Soon)</Button>
                              </Box>
                            </InlineStack>
                          </Card>
                        ))}
                      </BlockStack>
                    )}

                    {warnings.length > 0 && (
                      <>
                        <Divider />
                        <BlockStack gap="200">
                          <Text as="h3" variant="headingSm" tone="caution">Warnings</Text>
                          {warnings.map(issue => (
                            <Card key={issue.id} background="bg-surface-warning">
                              <InlineStack gap="300" blockAlign="center" wrap={false}>
                                {getSeverityIcon(issue.severity)}
                                <BlockStack gap="100">
                                  <Text as="p" variant="bodyMd" fontWeight="bold">Improve {issue.field}</Text>
                                  <Text as="p" variant="bodySm">{issue.message}</Text>
                                </BlockStack>
                              </InlineStack>
                            </Card>
                          ))}
                        </BlockStack>
                      </>
                    )}

                    {recommendations.length > 0 && (
                      <>
                        <Divider />
                        <BlockStack gap="200">
                          <Text as="h3" variant="headingSm" tone="subdued">Recommendations</Text>
                          {recommendations.map(issue => (
                            <Card key={issue.id} background="bg-surface-secondary">
                              <InlineStack gap="300" blockAlign="center" wrap={false}>
                                {getSeverityIcon(issue.severity)}
                                <BlockStack gap="100">
                                  <Text as="p" variant="bodyMd" fontWeight="bold">Optimize {issue.field}</Text>
                                  <Text as="p" variant="bodySm">{issue.message}</Text>
                                </BlockStack>
                              </InlineStack>
                            </Card>
                          ))}
                        </BlockStack>
                      </>
                    )}
                  </BlockStack>
                </BlockStack>
              </Box>
            </Card>
          </Layout.Section>
        </Layout>
      </Page>
    </AppProvider>
  );
}
