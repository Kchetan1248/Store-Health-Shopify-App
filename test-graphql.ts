import prisma from './app/db.server.js';
import { unauthenticated } from './app/shopify.server.js';

async function testFetch() {
  try {
    const job = await prisma.job.findFirst({
      where: { type: "FULL_CATALOG_SCAN" },
      include: { store: true }
    });
    console.log("Found Job:", job);

    if (job && job.store) {
      console.log("Fetching from Shopify:", job.store.shop);
      const { admin } = await unauthenticated.admin(job.store.shop);
      console.log("Admin object created.");

      const response = await admin.graphql(
        `#graphql
        query {
          products(first: 5) {
            edges {
              node {
                id
                title
                status
              }
            }
          }
        }`
      );
      
      const { data } = await response.json();
      console.log("Shopify GraphQL Data:", JSON.stringify(data, null, 2));
    }
  } catch (error) {
    console.error("Test Failed:", error);
  } finally {
    await prisma.$disconnect();
  }
}

testFetch();
