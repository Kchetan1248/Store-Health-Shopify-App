import prisma from './app/db.server.js';
import { shopifyApp } from "@shopify/shopify-app-remix/server";
import { PrismaSessionStorage } from "@shopify/shopify-app-session-storage-prisma";

async function testFetch() {
  const store = await prisma.store.findFirst();
  const session = await prisma.session.findFirst({ where: { shop: store.shop } });
  
  if (!session) {
    console.log("No session found!");
    return;
  }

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
    
    const { data } = await response.json();
    console.log("Data:", data);
    const shopifyProducts = data.products.edges.map((e: any) => e.node);
    console.log("Products:", shopifyProducts);
  } catch (err) {
    console.log("ERROR CATCHED:");
    console.log(err);
    console.log("Error message:", err.message);
  } finally {
    await prisma.$disconnect();
  }
}

testFetch();
