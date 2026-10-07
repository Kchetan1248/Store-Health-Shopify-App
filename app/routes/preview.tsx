import type { LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData, useNavigate } from "@remix-run/react";
import {
  AppProvider,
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
  Banner
} from "@shopify/polaris";
import { useState, useEffect } from "react";
import polarisTranslations from "@shopify/polaris/locales/en.json";
import polarisStyles from "@shopify/polaris/build/esm/styles.css?url";

export const links = () => [{ rel: "stylesheet", href: polarisStyles }];

const MOCK_METRICS = {
  overallScore: 84,
  totalProducts: 2450,
  criticalIssues: 120,
  needsAttention: 510,
  healthy: 1820,
};

const MOCK_PRODUCTS = [
  { id: '1', title: 'Nike Air Max', status: 'Needs Attention', score: 72, issues: 2 },
  { id: '2', title: 'Wooden Dining Table', status: 'Critical', score: 45, issues: 5 },
  { id: '3', title: 'Leather Sofa', status: 'Healthy', score: 98, issues: 0 },
  { id: '4', title: 'Wireless Headphones', status: 'Needs Attention', score: 81, issues: 1 },
  { id: '5', title: 'Cotton T-Shirt', status: 'Critical', score: 30, issues: 7 },
];

export const loader = async () => {
  return { metrics: MOCK_METRICS, products: MOCK_PRODUCTS };
};

export default function PreviewDashboard() {
  const { metrics, products } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);

  const startMockScan = () => {
    setIsScanning(true);
    setScanProgress(0);
  };

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isScanning && scanProgress < 100) {
      interval = setInterval(() => {
        setScanProgress(prev => {
          if (prev >= 100) {
            clearInterval(interval);
            setTimeout(() => setIsScanning(false), 2000); // Hide after 2s
            return 100;
          }
          return prev + 10;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isScanning, scanProgress]);
  
  const resourceName = {
    singular: 'product',
    plural: 'products',
  };

  const {selectedResources, allResourcesSelected, handleSelectionChange} =
    useIndexResourceState(products);

  const handleBulkAutoFix = () => {
    shopify.toast.show(`Mock: Auto-Fixing ${selectedResources.length} products in the background...`);
    // In the real app, this dispatches to the background queue
  };

  const promotedBulkActions = [
    {
      content: 'Auto-Fix Selected (Mock)',
      onAction: handleBulkAutoFix,
    },
  ];

  const rowMarkup = products.map(
    ({id, title, status, score, issues}, index) => (
      <IndexTable.Row
        id={id}
        key={id}
        selected={selectedResources.includes(id)}
        position={index}
      >
        <IndexTable.Cell>
          <Text variant="bodyMd" fontWeight="bold" as="span">
            {title}
          </Text>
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
          <Text as="span" variant="bodyMd">{issues > 0 ? `${issues} issues` : 'None'}</Text>
        </IndexTable.Cell>
        <IndexTable.Cell>
          <Button variant="plain" onClick={() => navigate(`/preview/product/${id}`)}>View Details</Button>
        </IndexTable.Cell>
      </IndexTable.Row>
    ),
  );

  return (
    <AppProvider i18n={polarisTranslations}>
      <Page
        fullWidth
        title="Catalog Guardian (Local Preview)"
        primaryAction={{
          content: "Scan Catalog Now",
          onAction: startMockScan,
          disabled: isScanning,
        }}
      >
        <BlockStack gap="500">
          {isScanning && (
            <Layout>
              <Layout.Section>
                <Banner tone="info" title="Scanning Catalog in Background">
                  <BlockStack gap="200">
                    <Text as="p" variant="bodyMd">
                      The AI is currently analyzing all 2,450 products for SEO, content, and missing metadata. You can leave this page.
                    </Text>
                    <ProgressBar progress={scanProgress} size="small" tone="primary" />
                    <Text as="p" variant="bodySm" tone="subdued">{scanProgress}% Complete</Text>
                  </BlockStack>
                </Banner>
              </Layout.Section>
            </Layout>
          )}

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
                      <Text as="p" variant="bodySm" tone="subdued">Total Products</Text>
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

          <Layout>
            <Layout.Section>
              <Card padding="0">
                <Box padding="400">
                  <Text as="h3" variant="headingMd">Products Needing Attention</Text>
                </Box>
                <IndexTable
                  resourceName={resourceName}
                  itemCount={products.length}
                  selectedItemsCount={allResourcesSelected ? 'All' : selectedResources.length}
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
              </Card>
            </Layout.Section>
          </Layout>
        </BlockStack>
      </Page>
    </AppProvider>
  );
}
