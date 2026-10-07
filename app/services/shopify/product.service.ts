import { FetchProductsResponse, NormalizedProduct } from "../../types/product";
type MetafieldValue = {
  namespace: string;
  key: string;
  value: string;
  type: "single_line_text_field" | "multi_line_text_field";
};

function parseMetafieldSuggestion(suggestedValue: string): MetafieldValue[] {
  let parsedValue: unknown;

  try {
    parsedValue = JSON.parse(suggestedValue);
  } catch {
    throw new Error(
      "Invalid metafield suggestion. Expected a JSON object such as {\"custom.material\": \"Cotton\"}."
    );
  }

  if (!parsedValue || Array.isArray(parsedValue) || typeof parsedValue !== "object") {
    throw new Error("Invalid metafield suggestion. Expected a non-empty JSON object.");
  }

  const entries = Object.entries(parsedValue);
  if (entries.length === 0) {
    throw new Error("Invalid metafield suggestion. At least one metafield is required.");
  }

  return entries.map(([identifier, value]) => {
    const separatorIndex = identifier.lastIndexOf(".");
    const namespace = identifier.slice(0, separatorIndex);
    const key = identifier.slice(separatorIndex + 1);

    if (separatorIndex < 1 || !namespace || !key || typeof value !== "string" || !value.trim()) {
      throw new Error(
        "Invalid metafield suggestion. Each entry must use a namespace.key identifier and a non-empty string value."
      );
    }

    return {
      namespace,
      key,
      value,
      type: value.includes("\n") ? "multi_line_text_field" : "single_line_text_field",
    };
  });
}

const GET_PRODUCTS_QUERY = `
  query GetProducts($first: Int!, $after: String) {
    products(first: $first, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          title
          handle
          descriptionHtml
          description
          vendor
          productType
          status
          tags
          createdAt
          updatedAt
          seo {
            title
            description
          }
          totalInventory
          variantsCount {
            count
          }
          media(first: 10) {
            edges {
              node {
                ... on MediaImage {
                  id
                  image {
                    url
                    altText
                  }
                }
              }
            }
          }
          metafields(first: 20) {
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
  }
`;


const GET_PRODUCT_BY_ID_QUERY = `
  query GetProductById($id: ID!) {
    product(id: $id) {
      id
      title
      handle
      descriptionHtml
      description
      vendor
      productType
      status
      tags
      createdAt
      updatedAt
      seo {
        title
        description
      }
      totalInventory
      variantsCount {
        count
      }
      media(first: 10) {
        edges {
          node {
            ... on MediaImage {
              id
              image {
                url
                altText
              }
            }
          }
        }
      }
      metafields(first: 20) {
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
`;


/**
 * Normalizes a raw Shopify GraphQL Product node into our standard NormalizedProduct format.
 */
function normalizeProduct(node: any): NormalizedProduct {
  const images = node.media?.edges
    .filter((mediaEdge: any) => mediaEdge.node.image)
    .map((mediaEdge: any) => ({
      id: mediaEdge.node.id,
      url: mediaEdge.node.image.url,
      altText: mediaEdge.node.image.altText || null,
    })) || [];

  const metafields = node.metafields?.edges
    .map((mfEdge: any) => ({
      id: mfEdge.node.id,
      namespace: mfEdge.node.namespace,
      key: mfEdge.node.key,
      value: mfEdge.node.value,
    })) || [];

  return {
    id: node.id,
    title: node.title,
    handle: node.handle,
    descriptionHtml: node.descriptionHtml,
    descriptionText: node.description || "",
    vendor: node.vendor,
    productType: node.productType,
    status: node.status,
    tags: node.tags || [],
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    seo: {
      title: node.seo?.title || null,
      description: node.seo?.description || null,
    },
    images,
    variantsCount: node.variantsCount?.count || 0,
    totalInventory: node.totalInventory || 0,
    metafields,
  };
}

/**
 * Fetches a paginated list of products from Shopify.
 */
export async function fetchProducts(
  graphql: any,
  limit: number = 50,
  cursor: string | null = null
): Promise<FetchProductsResponse> {
  const response = await graphql(GET_PRODUCTS_QUERY, {
    variables: {
      first: limit,
      after: cursor,
    },
  });

  const parsed = await response.json();

  if (parsed.errors) {
    throw new Error(`Shopify GraphQL Error (fetchProducts): ${JSON.stringify(parsed.errors)}`);
  }

  const { products } = parsed.data;

  const normalizedProducts = products.edges.map((edge: any) => normalizeProduct(edge.node));

  return {
    products: normalizedProducts,
    pageInfo: products.pageInfo,
  };
}

/**
 * Applies a specific fix to a Shopify product via GraphQL mutation.
 */
export async function applyProductFix(
  graphql: any,
  productId: string,
  field: string,
  newValue: string
) {
  if (field === "metafields") {
    const metafields = parseMetafieldSuggestion(newValue).map((metafield) => ({
      ownerId: productId,
      ...metafield,
    }));

    const response = await graphql(
      `
        mutation metafieldsSet($metafields: [MetafieldsSetInput!]!) {
          metafieldsSet(metafields: $metafields) {
            metafields {
              id
              namespace
              key
              value
              type
            }
            userErrors {
              field
              message
              code
            }
          }
        }
      `,
      { variables: { metafields } }
    );

    const responseJson = await response.json();
    if (responseJson.errors?.length) {
      throw new Error(`GraphQL Error: ${responseJson.errors[0].message}`);
    }

    const userErrors = responseJson.data?.metafieldsSet?.userErrors;
    if (userErrors?.length) {
      throw new Error(`Shopify User Error: ${userErrors[0].message}`);
    }

    return true;
  }
  if (field === "image_alt_text") {
    let altTextMap: Record<string, string> = {};
    try {
      altTextMap = JSON.parse(newValue);
    } catch(e) {
      throw new Error("Invalid alt text suggestion format from AI");
    }
    
    const mediaToUpdate = Object.entries(altTextMap).map(([id, alt]) => ({
      id,
      alt
    }));

    const response = await graphql(
      `
        mutation productUpdateMedia($media: [UpdateMediaInput!]!, $productId: ID!) {
          productUpdateMedia(media: $media, productId: $productId) {
            media {
              alt
            }
            userErrors {
              field
              message
            }
          }
        }
      `,
      { variables: { media: mediaToUpdate, productId } }
    );
    const responseJson = await response.json();
    if (responseJson.errors?.length) throw new Error(`GraphQL Error: ${responseJson.errors[0].message}`);
    const userErrors = responseJson.data?.productUpdateMedia?.userErrors;
    if (userErrors?.length) throw new Error(`Shopify User Error: ${userErrors[0].message}`);
    
    return true;
  }

  let input: any = { id: productId };

  if (field === "description") {
    input.descriptionHtml = newValue;
  } else if (field === "seo_title" || field === "seo.title") {
    const existing = await fetchProductById(graphql, productId);
    input.seo = { 
      title: newValue, 
      description: existing?.seo?.description || undefined 
    };
  } else if (field === "seo_description" || field === "seo.description") {
    const existing = await fetchProductById(graphql, productId);
    input.seo = { 
      description: newValue, 
      title: existing?.seo?.title || undefined 
    };
  } else if (field === "vendor") {
    input.vendor = newValue;
  } else if (field === "productType" || field === "product_type") {
    input.productType = newValue;
  } else {
    throw new Error(`Unsupported field for auto-fix: ${field}`);
  }

  const response = await graphql(
    `
      mutation productUpdate($input: ProductInput!) {
        productUpdate(input: $input) {
          product {
            id
          }
          userErrors {
            field
            message
          }
        }
      }
    `,
    {
      variables: {
        input,
      },
    }
  );

  const responseJson = await response.json();
  const { data, errors } = responseJson;

  if (errors) {
    throw new Error(`GraphQL Error: ${errors[0].message}`);
  }

  const userErrors = data?.productUpdate?.userErrors;
  if (userErrors && userErrors.length > 0) {
    throw new Error(`Shopify User Error: ${userErrors[0].message}`);
  }

  return true;
}

/**
 * Fetches a single product by ID from Shopify.
 */
export async function fetchProductById(
  graphql: any,
  id: string
): Promise<NormalizedProduct | null> {
  const response = await graphql(GET_PRODUCT_BY_ID_QUERY, {
    variables: { id },
  });

  const parsed = await response.json();

  if (parsed.errors) {
    throw new Error(`Shopify GraphQL Error (fetchProductById): ${JSON.stringify(parsed.errors)}`);
  }

  const { product } = parsed.data;

  if (!product) return null;

  return normalizeProduct(product);
}
