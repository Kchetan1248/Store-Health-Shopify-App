import prisma from "../../db.server";
import { calculateHealthScore } from "./scoring.service";
import { unauthenticated } from "../../shopify.server";
import { applyProductFix } from "../shopify/product.service";

export async function enqueueJob(storeId: string, type: string, payload?: string) {
  const job = await prisma.job.create({
    data: {
      storeId,
      type,
      payload,
      status: "PENDING",
      progress: 0,
    },
  });
  
  // Process immediately in the background (fire and forget)
  processJob(job.id).catch(console.error);
  
  return job;
}

export async function processJob(jobId: string) {
  try {
    const job = await prisma.job.findUnique({ 
      where: { id: jobId },
      include: { store: true }
    });
    if (!job) return;

    // Mark as processing
    await prisma.job.update({
      where: { id: job.id },
      data: { status: "PROCESSING", progress: 10 },
    });

    console.log(`[Queue] Starting Job ${job.id} of type ${job.type}`);

    // Process the job based on type
    if (job.type === "FULL_CATALOG_SCAN") {
      // Mock processing logic for MVP (with artificial delay so UI can show progress)
      for (let i = 20; i <= 100; i += 20) {
        await new Promise(resolve => setTimeout(resolve, 800)); // 0.8s delay per tick
        await prisma.job.update({
          where: { id: job.id },
          data: { progress: i },
        });
        console.log(`[Queue] Job ${job.id} progress: ${i}%`);
      }
    }

    // Real fetching of products from Shopify
    if (job.type === "FULL_CATALOG_SCAN") {
      try {
        if (!job.payload) throw new Error("No payload provided in job");
        const shopifyProducts = JSON.parse(job.payload);

        for (const sp of shopifyProducts) {
          const product = await prisma.product.upsert({
            where: { storeId_shopifyProductId: { storeId: job.storeId, shopifyProductId: sp.id } },
            update: {
              title: sp.title,
              status: sp.status || "ACTIVE",
            },
            create: {
              storeId: job.storeId,
              shopifyProductId: sp.id,
              title: sp.title,
              status: sp.status || "ACTIVE",
            }
          });
          
          // Dynamic analysis logic for real products
            const hasDesc = !!sp.descriptionHtml && sp.descriptionHtml.length > 10;
            const images = sp.images?.edges?.map((e: any) => e.node) || [];
            const hasMedia = images.length > 0;
            const hasMissingAlt = images.some((img: any) => !img.altText || img.altText.trim() === "");
            const hasShortAlt = images.some((img: any) => img.altText && img.altText.trim().length > 0 && img.altText.trim().length < 15);
            const missingAltImages = images.filter((img: any) => !img.altText || img.altText.trim().length < 15);
            const hasType = !!sp.productType;
            const hasTags = sp.tags && sp.tags.length > 0;
            const hasVendor = !!sp.vendor;
            const seoTitle = sp.seo?.title;
            const seoDesc = sp.seo?.description;

            const fieldStatuses = {
              title: { status: "AVAILABLE", message: "Title is set." },
              description: { 
                status: hasDesc ? "AVAILABLE" : "MISSING", 
                message: hasDesc ? "Description is available." : "Product description is missing or too short." 
              },
              media: { 
                status: hasMedia ? "AVAILABLE" : "MISSING", 
                message: hasMedia ? "Media is available." : "Missing product images or media." 
              },
              product_type: { 
                status: hasType ? "AVAILABLE" : "NOT_NECESSARY", 
                message: hasType ? "Product type categorized." : "No product type (Not strictly necessary)." 
              },
              tags: { 
                status: hasTags ? "AVAILABLE" : "NOT_NECESSARY", 
                message: hasTags ? "Tags are set." : "No tags found." 
              },
              vendor: { 
                status: hasVendor ? "AVAILABLE" : "NOT_NECESSARY", 
                message: hasVendor ? "Vendor is set." : "Vendor is missing." 
              },
              seo_title: { 
                status: seoTitle ? (seoTitle.length > 10 ? "AVAILABLE" : "NEEDS_OPTIMIZATION") : "MISSING", 
                message: seoTitle ? (seoTitle.length > 10 ? "SEO title is good." : "SEO title is too short.") : "SEO title is missing." 
              },
              seo_description: { 
                status: seoDesc ? (seoDesc.length > 20 ? "AVAILABLE" : "NEEDS_OPTIMIZATION") : "MISSING", 
                message: seoDesc ? (seoDesc.length > 20 ? "SEO description is good." : "SEO description is too short.") : "SEO description is missing." 
              },
              metafields: { 
                status: (sp.metafields?.edges?.length > 0) ? "AVAILABLE" : "NEEDS_OPTIMIZATION", 
                message: (sp.metafields?.edges?.length > 0) ? "Product has custom metafields." : "Missing recommended metafields (e.g. Material, Care Instructions)." 
              },
              image_alt_text: {
                status: hasMissingAlt ? "MISSING" : (hasShortAlt ? "NEEDS_OPTIMIZATION" : (hasMedia ? "AVAILABLE" : "NOT_NECESSARY")),
                message: hasMissingAlt ? "Some images are missing SEO Alt-Text." : (hasShortAlt ? "Some image Alt-Texts are too short or generic." : "All images have good Alt-Text."),
                data: missingAltImages.map((img: any) => img.id) // save the IDs of images needing fix
              }
            };

            const issuesToCreate: any[] = [];
            Object.entries(fieldStatuses).forEach(([field, data]) => {
              if (data.status === "MISSING") {
                issuesToCreate.push({ field, message: data.message, severity: "CRITICAL", originalValue: JSON.stringify(data.data || null) });
              } else if (data.status === "NEEDS_OPTIMIZATION") {
                issuesToCreate.push({ field, message: data.message, severity: "WARNING", originalValue: JSON.stringify(data.data || null) });
              }
            });

            const scores = calculateHealthScore(
              issuesToCreate.map(i => ({ field: i.field, severity: i.severity, message: i.message })),
              job.store ? {
                content: job.store.weightContent,
                images: job.store.weightImages,
                seo: job.store.weightSeo,
                attributes: job.store.weightAttributes,
                storeRules: job.store.weightStoreRules
              } : undefined
            );

            await prisma.productAnalysis.create({
              data: {
                productId: product.id,
                scoreOverall: scores.overall,
                scoreContent: scores.content,
                scoreImages: scores.images,
                scoreSeo: scores.seo,
                scoreAttributes: scores.attributes,
                fieldStatuses: JSON.stringify(fieldStatuses),
                issues: {
                  create: issuesToCreate
                }
              }
            });
        }
      } catch (err) {
        console.error("Failed to parse products from job payload", err);
      }
    } else if (job.type === "BULK_APPLY_FIXES") {
      try {
        const payload = JSON.parse(job.payload || "{}");
        const fixes = payload.fixes || [];
        
        if (fixes.length > 0) {
          const { admin } = await unauthenticated.admin(job.store.shop);
          const graphql = admin.graphql;

          // Group fixes by product to recalculate score per product
          const fixesByProduct: Record<string, any[]> = {};
          for (const fix of fixes) {
            if (!fixesByProduct[fix.productId]) fixesByProduct[fix.productId] = [];
            fixesByProduct[fix.productId].push(fix);
          }

          let i = 0;
          for (const productId of Object.keys(fixesByProduct)) {
            const productFixes = fixesByProduct[productId];
            
            for (const fix of productFixes) {
              await applyProductFix(graphql, fix.productId, fix.field, fix.value);
              
              await prisma.productIssue.update({
                where: { id: fix.issueId },
                data: { status: "RESOLVED" }
              });
              
              await prisma.productRecommendation.update({
                where: { id: fix.recommendationId },
                data: { status: "APPROVED", appliedAt: new Date() }
              });
            }

            // Recalculate Health Score for this product
            const analysis = await prisma.productAnalysis.findFirst({
              where: { product: { shopifyProductId: productId, storeId: job.storeId } },
              orderBy: { analyzedAt: 'desc' },
              include: { issues: true }
            });
            
            if (analysis) {
              const newAnalysis = calculateHealthScore(analysis.issues.map((iss: any) => ({
                field: iss.field,
                severity: iss.severity,
                message: iss.message
              })));
              
              await prisma.productAnalysis.update({
                where: { id: analysis.id },
                data: {
                  scoreOverall: newAnalysis.overall,
                  scoreContent: newAnalysis.content,
                  scoreImages: newAnalysis.images,
                  scoreSeo: newAnalysis.seo,
                  scoreAttributes: newAnalysis.attributes,
                }
              });
            }

            i++;
            // Update progress
            await prisma.job.update({
              where: { id: job.id },
              data: { progress: Math.round((i / Object.keys(fixesByProduct).length) * 100) },
            });
          }
        }
      } catch (err) {
        console.error("Failed to parse or execute bulk apply fixes payload", err);
      }
    }

    // Mark as completed
    await prisma.job.update({
      where: { id: job.id },
      data: { status: "COMPLETED", progress: 100 },
    });

    console.log(`[Queue] Job ${job.id} completed successfully.`);
  } catch (error) {
    console.error("[Queue] Error processing job:", error);
    await prisma.job.update({
      where: { id: jobId },
      data: { status: "FAILED" }
    });
  }
}
