import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, payload, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);
  
  // This app does not store customer data, so there is nothing to provide.
  // We simply return a 200 OK to acknowledge receipt as required by Shopify.

  return new Response(null, { status: 200 });
};
