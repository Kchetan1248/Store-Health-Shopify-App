import {
  Page,
  Layout,
  Card,
  BlockStack,
  Text,
  RangeSlider,
  Button,
  InlineStack,
  Box,
  Banner
} from "@shopify/polaris";
import { useState } from "react";
import { useNavigate } from "@remix-run/react";

export default function PreviewSettings() {
  const navigate = useNavigate();

  // Mock initial state
  const [content, setContent] = useState(25);
  const [images, setImages] = useState(20);
  const [seo, setSeo] = useState(20);
  const [attributes, setAttributes] = useState(20);
  const [storeRules, setStoreRules] = useState(15);
  const [isSaving, setIsSaving] = useState(false);

  const totalWeight = content + images + seo + attributes + storeRules;

  const handleSave = () => {
    setIsSaving(true);
    setTimeout(() => {
      setIsSaving(false);
      shopify.toast.show("Mock settings saved locally!");
    }, 1000);
  };

  return (
    <Page
      title="Settings & Configuration (Preview)"
      subtitle="Adjust how the AI calculates your Catalog Health Score."
      backAction={{ content: "Dashboard", onAction: () => navigate("/preview") }}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="500">
            
            {totalWeight !== 100 && (
              <Banner tone="critical">
                <p>The total weight currently adds up to <strong>{totalWeight}%</strong>. It must add up to exactly 100% before you can save.</p>
              </Banner>
            )}

            <Card>
              <BlockStack gap="400">
                <Text as="h3" variant="headingMd">Health Score Weights</Text>
                <Text as="p" variant="bodyMd" tone="subdued">
                  Customize the importance of each category. For example, if SEO is critical to your business, increase its weight.
                </Text>

                <Box paddingBlockStart="400">
                  <RangeSlider
                    label="Content Weight (Descriptions, Titles)"
                    value={content}
                    onChange={(v) => setContent(v as number)}
                    output
                    suffix={<Text as="span" variant="bodyMd">{content}%</Text>}
                  />
                </Box>

                <Box paddingBlockStart="200">
                  <RangeSlider
                    label="Image Weight (Quality, Alt Text)"
                    value={images}
                    onChange={(v) => setImages(v as number)}
                    output
                    suffix={<Text as="span" variant="bodyMd">{images}%</Text>}
                  />
                </Box>

                <Box paddingBlockStart="200">
                  <RangeSlider
                    label="SEO Weight (Meta titles, Tags)"
                    value={seo}
                    onChange={(v) => setSeo(v as number)}
                    output
                    suffix={<Text as="span" variant="bodyMd">{seo}%</Text>}
                  />
                </Box>

                <Box paddingBlockStart="200">
                  <RangeSlider
                    label="Attributes Weight (Vendor, Product Type)"
                    value={attributes}
                    onChange={(v) => setAttributes(v as number)}
                    output
                    suffix={<Text as="span" variant="bodyMd">{attributes}%</Text>}
                  />
                </Box>

                <Box paddingBlockStart="200">
                  <RangeSlider
                    label="Custom Store Rules Weight"
                    value={storeRules}
                    onChange={(v) => setStoreRules(v as number)}
                    output
                    suffix={<Text as="span" variant="bodyMd">{storeRules}%</Text>}
                  />
                </Box>

              </BlockStack>
            </Card>

            <InlineStack align="end">
              <Button 
                variant="primary" 
                onClick={handleSave} 
                loading={isSaving}
                disabled={totalWeight !== 100}
              >
                Save Settings
              </Button>
            </InlineStack>

          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
