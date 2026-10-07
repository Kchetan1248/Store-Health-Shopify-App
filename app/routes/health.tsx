import { json } from "@remix-run/node";

export const loader = async () => {
  return json({
    status: "ok",
    message: "Catalog Guardian App Foundation is active",
    timestamp: new Date().toISOString(),
  });
};
