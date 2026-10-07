import { ActionFunctionArgs, LoaderFunctionArgs, json } from "@remix-run/node";
import { useLoaderData, useSubmit, useNavigation } from "@remix-run/react";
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
import { useState, useCallback } from "react";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);

  // Get or create the store configuration
  const store = await prisma.store.upsert({
    where: { shop: session.shop },
    update: {},
    create: {
      shop: session.shop,
      accessToken: session.accessToken,
    },
  });

  return json({
    weights: {
      content: store.weightContent,
      images: store.weightImages,
      seo: store.weightSeo,
      attributes: store.weightAttributes,
      storeRules: store.weightStoreRules,
    }
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();

  const weights = {
    weightContent: parseInt(formData.get("content") as string, 10),
    weightImages: parseInt(formData.get("images") as string, 10),
    weightSeo: parseInt(formData.get("seo") as string, 10),
    weightAttributes: parseInt(formData.get("attributes") as string, 10),
    weightStoreRules: parseInt(formData.get("storeRules") as string, 10),
  };

  const total = Object.values(weights).reduce((a, b) => a + b, 0);

  if (total !== 100) {
    return json({ error: "Weights must add up to exactly 100%" }, { status: 400 });
  }

  await prisma.store.update({
    where: { shop: session.shop },
    data: weights,
  });

  return json({ success: true });
};

export default function Settings() {
  const { weights } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  const navigation = useNavigation();

  const isSaving = navigation.state === "submitting";

  const [content, setContent] = useState(weights.content);
  const [images, setImages] = useState(weights.images);
  const [seo, setSeo] = useState(weights.seo);
  const [attributes, setAttributes] = useState(weights.attributes);
  const [storeRules, setStoreRules] = useState(weights.storeRules);

  const totalWeight = content + images + seo + attributes + storeRules;

  const handleSave = () => {
    const formData = new FormData();
    formData.append("content", content.toString());
    formData.append("images", images.toString());
    formData.append("seo", seo.toString());
    formData.append("attributes", attributes.toString());
    formData.append("storeRules", storeRules.toString());
    
    submit(formData, { method: "post" });
  };

  return (
    <Page
      title="Settings & Configuration"
      subtitle="Adjust how the AI calculates your Catalog Health Score."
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
