import { LoaderFunctionArgs, json } from "@remix-run/node";
import { authenticate, unauthenticated } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  
  try {
    const { admin } = await unauthenticated.admin(session.shop);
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
    return json({ success: true, data });
  } catch (error: any) {
    return json({ success: false, error: error.message, stack: error.stack });
  }
};
