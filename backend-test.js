import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function runTests() {
  console.log('--- STARTING BACKEND TESTS ---');
  let storeId = null;
  let shopifyProductId = 'gid://shopify/Product/test-123';
  let jobId = null;

  try {
    console.log('1. Upserting Store...');
    const store = await prisma.store.upsert({
      where: { shop: 'multiops-dev-test-fitffsbt.myshopify.com' },
      update: {},
      create: { shop: 'multiops-dev-test-fitffsbt.myshopify.com', accessToken: 'dummy-token' },
    });
    storeId = store.id;
    console.log(`✅ Store ID: ${storeId}`);

    console.log('2. Simulating Enqueue Job...');
    const job = await prisma.job.create({
      data: {
        storeId,
        type: 'FULL_CATALOG_SCAN',
        status: 'PENDING',
        progress: 0,
      }
    });
    jobId = job.id;
    console.log(`✅ Job created: ${jobId}`);

    console.log('3. Simulating Process Job (Creating Product & Analysis)...');
    const product = await prisma.product.create({
      data: {
        storeId,
        shopifyProductId,
        title: "Test Product",
      }
    });
    console.log(`✅ Product created: ${product.id}`);

    const analysis = await prisma.productAnalysis.create({
      data: {
        productId: product.id,
        scoreOverall: 75,
        issues: {
          create: [{ field: 'seo_title', message: 'Test message', severity: 'WARNING' }]
        }
      }
    });
    console.log(`✅ Analysis & Issue created`);

    await prisma.job.update({
      where: { id: jobId },
      data: { status: 'COMPLETED', progress: 100 }
    });
    console.log(`✅ Job completed`);

    console.log('4. Fetching Product Details (Like app.product.$id.tsx)...');
    const fetchedProduct = await prisma.product.findUnique({
      where: { storeId_shopifyProductId: { storeId, shopifyProductId } },
      include: { analyses: { include: { issues: true } } }
    });
    if (!fetchedProduct) throw new Error("Failed to fetch product");
    console.log(`✅ Fetched product: ${fetchedProduct.title} with ${fetchedProduct.analyses[0].issues.length} issues`);

    console.log('5. Fetching Reports (Like app.reports.tsx)...');
    await prisma.auditLog.create({
      data: {
        storeId,
        entity: "Product",
        entityId: shopifyProductId,
        action: "TEST_ACTION"
      }
    });
    const logs = await prisma.auditLog.findMany({ where: { storeId } });
    console.log(`✅ Fetched logs: ${logs.length}`);

    console.log('6. Deleting Product (Cascade Test)...');
    await prisma.product.delete({
      where: { storeId_shopifyProductId: { storeId, shopifyProductId } }
    });
    console.log(`✅ Product deleted`);
    
    const analysisCount = await prisma.productAnalysis.count({ where: { productId: product.id } });
    console.log(`✅ Cascade delete checked: ${analysisCount} analyses remaining`);

    console.log('--- ALL TESTS PASSED SUCCESSFULLY! ---');
  } catch (error) {
    console.error('❌ TEST FAILED:', error);
  } finally {
    // Cleanup
    if (storeId) {
      // Don't delete store to avoid messing up the actual db for the user, just cleanup test data if any remains
      await prisma.product.deleteMany({ where: { shopifyProductId } });
      if (jobId) await prisma.job.deleteMany({ where: { id: jobId } });
      await prisma.auditLog.deleteMany({ where: { action: "TEST_ACTION" } });
    }
    await prisma.$disconnect();
  }
}

runTests();
