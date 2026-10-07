import { useNavigate } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  Text,
  IndexTable,
  Badge,
  InlineStack,
  Box,
  Divider
} from "@shopify/polaris";

export default function PreviewReports() {
  const navigate = useNavigate();

  // Mock Data
  const stats = {
    totalFixes: 142,
    aiFixes: 98,
    merchantFixes: 44,
  };

  const logs = [
    { id: "1", timestamp: new Date(Date.now() - 1000 * 60 * 5).toISOString(), action: "AUTO_FIX_APPLIED", entity: "Product (Nike Air Max)", keysChanged: "seo.title, description", triggeredBy: "MERCHANT" },
    { id: "2", timestamp: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(), action: "AUTO_FIX_APPLIED", entity: "Product (Leather Sofa)", keysChanged: "vendor", triggeredBy: "AUTOMATION" },
    { id: "3", timestamp: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(), action: "AUTO_FIX_APPLIED", entity: "Product (Wireless Headphones)", keysChanged: "description", triggeredBy: "MERCHANT" },
  ];

  const rowMarkup = logs.map(
    (log, index) => {
      const isAutomation = log.triggeredBy === "AUTOMATION";

      return (
        <IndexTable.Row id={log.id} key={log.id} position={index}>
          <IndexTable.Cell>
            <Text variant="bodyMd" fontWeight="bold" as="span">
              {new Date(log.timestamp).toLocaleString()}
            </Text>
          </IndexTable.Cell>
          <IndexTable.Cell>
            <Badge tone={log.action === "AUTO_FIX_APPLIED" ? "success" : "info"}>
              {log.action.replace(/_/g, " ")}
            </Badge>
          </IndexTable.Cell>
          <IndexTable.Cell>{log.entity}</IndexTable.Cell>
          <IndexTable.Cell>{log.keysChanged}</IndexTable.Cell>
          <IndexTable.Cell>
            <Badge tone={isAutomation ? "magic" : "base"}>
              {log.triggeredBy}
            </Badge>
          </IndexTable.Cell>
        </IndexTable.Row>
      );
    }
  );

  return (
    <Page
      title="Analytics & Reports (Preview)"
      subtitle="Track your store's health progress and AI activity."
      backAction={{ content: "Dashboard", onAction: () => navigate("/preview") }}
    >
      <Layout>
        <Layout.Section>
          <InlineStack gap="400" wrap={false} blockAlign="stretch">
            <Box width="33%">
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="headingSm" tone="subdued">Total Fixes Applied</Text>
                  <Text as="p" variant="heading3xl">{stats.totalFixes}</Text>
                </BlockStack>
              </Card>
            </Box>
            <Box width="33%">
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="headingSm" tone="subdued">AI Automated Fixes</Text>
                  <Text as="p" variant="heading3xl">{stats.aiFixes}</Text>
                </BlockStack>
              </Card>
            </Box>
            <Box width="33%">
              <Card>
                <BlockStack gap="200">
                  <Text as="p" variant="headingSm" tone="subdued">Merchant Approved Fixes</Text>
                  <Text as="p" variant="heading3xl">{stats.merchantFixes}</Text>
                </BlockStack>
              </Card>
            </Box>
          </InlineStack>
        </Layout.Section>

        <Layout.Section>
          <Card padding="0">
            <Box padding="400">
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd">Audit Trail</Text>
                <Text as="p" variant="bodyMd" tone="subdued">
                  A transparent ledger of every change made to your catalog by the AI.
                </Text>
              </BlockStack>
            </Box>
            <Divider />
            <IndexTable
              resourceName={{ singular: "log", plural: "logs" }}
              itemCount={logs.length}
              headings={[
                { title: "Date" },
                { title: "Action" },
                { title: "Target" },
                { title: "Field Changed" },
                { title: "Triggered By" },
              ]}
              selectable={false}
            >
              {rowMarkup}
            </IndexTable>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
