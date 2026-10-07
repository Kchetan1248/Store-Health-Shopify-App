import { LoaderFunctionArgs, json } from "@remix-run/node";
import { useLoaderData, useNavigate } from "@remix-run/react";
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
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);

  const store = await prisma.store.findUnique({ where: { shop: session.shop } });
  if (!store) throw new Response("Store Not Found", { status: 404 });

  // Fetch all audit logs for this store, most recent first
  const logs = await prisma.auditLog.findMany({
    where: { storeId: store.id },
    orderBy: { timestamp: "desc" },
    take: 50, // Limit to recent 50 for MVP
  });

  // Calculate some basic stats
  const totalFixes = logs.filter(l => l.action === "AUTO_FIX_APPLIED").length;
  const aiFixes = logs.filter(l => l.action === "AUTO_FIX_APPLIED" && l.triggeredBy === "AUTOMATION").length;
  const merchantFixes = logs.filter(l => l.action === "AUTO_FIX_APPLIED" && l.triggeredBy === "MERCHANT").length;

  return json({
    logs,
    stats: {
      totalFixes,
      aiFixes,
      merchantFixes,
    }
  });
};

export default function Reports() {
  const { logs, stats } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  const rowMarkup = logs.map(
    (log, index) => {
      const isAutomation = log.triggeredBy === "AUTOMATION";
      const parsedAfter = log.afterState ? JSON.parse(log.afterState) : {};
      const keysChanged = Object.keys(parsedAfter).join(", ");

      return (
        <IndexTable.Row id={log.id} key={log.id} position={index}>
          <IndexTable.Cell>
            <Text variant="bodyMd" fontWeight="bold" as="span">
              {new Date(log.timestamp).toLocaleDateString()}
            </Text>
          </IndexTable.Cell>
          <IndexTable.Cell>
            <Badge tone={log.action === "AUTO_FIX_APPLIED" ? "success" : "info"}>
              {log.action.replace(/_/g, " ")}
            </Badge>
          </IndexTable.Cell>
          <IndexTable.Cell>{log.entity}</IndexTable.Cell>
          <IndexTable.Cell>{keysChanged}</IndexTable.Cell>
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
      title="Analytics & Reports"
      subtitle="Track your store's health progress and AI activity."
      backAction={{ content: "Dashboard", onAction: () => navigate("/app") }}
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
            {logs.length === 0 ? (
              <Box padding="400">
                <Text as="p" variant="bodyMd" tone="subdued" alignment="center">
                  No changes have been made yet. Use the Auto-Fix tool to start improving your catalog!
                </Text>
              </Box>
            ) : (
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
            )}
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
