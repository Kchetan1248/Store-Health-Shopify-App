import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, session, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // Webhook requests can trigger multiple times and after an app has already been uninstalled.
  // If this webhook already ran, the session may have been deleted previously.
  if (session) {
    await db.session.deleteMany({ where: { shop } });
  }

  // Delete our custom Store record. Thanks to Prisma's onDelete: Cascade,
  // this instantly wipes all Products, Analyses, Issues, Rules, and AuditLogs 
  // tied to this merchant, ensuring full GDPR compliance.
  await db.store.deleteMany({ where: { shop } });

  return new Response();
};
