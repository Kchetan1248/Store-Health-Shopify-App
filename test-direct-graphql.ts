import prisma from './app/db.server.js';
import { unauthenticated } from './app/shopify.server.js';
import { shopifyApp } from "@shopify/shopify-app-remix/server";

// We can't easily mock shopify.server.js if it crashes on import due to SHOPIFY_APP_URL.
// But wait, we can just run the query directly using native fetch to Shopify's GraphQL endpoint!

async function testFetch() {
  const store = await prisma.store.findFirst();
  const session = await prisma.session.findFirst({ where: { shop: store.shop } });
  
  if (!session) {
    console.log("No session found!");
    return;
  }

  console.log(`Using Shop: ${session.shop}, AccessToken: ${session.accessToken.substring(0, 5)}...`);

  try {
    const response = await fetch(`https://${session.shop}/admin/api/2024-01/graphql.json`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": session.accessToken
      },
      body: JSON.stringify({
        query: `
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
          }
        `
      })
    });
    
    const result = await response.json();
    console.log("GraphQL Result:", JSON.stringify(result, null, 2));
  } catch (error) {
    console.error("Fetch Error:", error);
  } finally {
    await prisma.$disconnect();
  }
}

testFetch();
