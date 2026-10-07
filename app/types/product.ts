export interface NormalizedProduct {
  id: string;
  title: string;
  handle: string;
  descriptionHtml: string;
  descriptionText: string;
  vendor: string;
  productType: string;
  status: 'ACTIVE' | 'ARCHIVED' | 'DRAFT';
  tags: string[];
  createdAt: string;
  updatedAt: string;
  seo: {
    title: string | null;
    description: string | null;
  };
  images: {
    id: string;
    url: string;
    altText: string | null;
  }[];
  variantsCount: number;
  totalInventory: number;
  metafields: {
    id: string;
    namespace: string;
    key: string;
    value: string;
  }[];
}

export interface FetchProductsResponse {
  products: NormalizedProduct[];
  pageInfo: {
    hasNextPage: boolean;
    endCursor: string | null;
  };
}
