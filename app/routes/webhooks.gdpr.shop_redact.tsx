import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, payload, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);
  
  // The shop owner has requested deletion of their store's data.
  // We delete the Store record, which automatically cascades and wipes 
  // all related Products, Rules, Logs, and Jobs from the database.
  
  await db.store.deleteMany({ where: { shop } });
  await db.session.deleteMany({ where: { shop } });

  return new Response(null, { status: 200 });
};
