// // app/routes/api.flow.set-tier.tsx
import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";

// export const action = async ({ request }: ActionFunctionArgs) => {
//   //try {
//   //const { admin, payload } = await authenticate.flow(request);

//   //   console.log("🔥 FLOW HIT");
//   //   console.log("==============", JSON.stringify(payload, null, 2));

//   //   const { customer_id, subtotal_amount, order_duration, current_month } =
//   //     payload.properties;

//   //   // Step 1 — Parse order duration
//   //   const { order_duration: duration } = JSON.parse(order_duration);
//   //   // "last_30_days" | "last_60_days" | "last_90_days"
//   //   const days = parseInt(duration.replace("last_", "").replace("_days", ""));

//   //   // Step 2 — Calculate date range
//   //   const now = new Date();
//   //   const fromDate = new Date(now);
//   //   fromDate.setDate(fromDate.getDate() - days);
//   //   // const fromDateISO = fromDate.toISOString();

//   //   // Step 3 — Fetch orders from order_history_log metaobject
//   //   const logsRes = await admin.graphql(
//   //     `#graphql
//   //   query GetOrderLogs {
//   //     metaobjects(type: "order_history_log", first: 250) {
//   //       nodes {
//   //         customer_id:     field(key: "customer_id")     { value }
//   //         subtotal_amount: field(key: "subtotal_amount") { value }
//   //         month:           field(key: "month")           { value }
//   //       }
//   //     }
//   //   }`,
//   //   );

//   //   const logsJson = await logsRes.json();
//   //   const allLogs = logsJson.data?.metaobjects?.nodes ?? [];

//   //   // Filter by customer and date range in JS
//   //   const fromDateMs = fromDate.getTime();
//   //   const logs = allLogs.filter((log: any) => {
//   //     const logCustomerId = log.customer_id?.value;
//   //     const logMonth = log.month?.value;
//   //     if (!logCustomerId || !logMonth) return false;
//   //     return (
//   //       logCustomerId === customer_id &&
//   //       new Date(logMonth).getTime() >= fromDateMs
//   //     );
//   //   });

//   //   const totalSpent = logs.reduce(
//   //     (sum: number, log: any) =>
//   //       sum + parseFloat(log.subtotal_amount?.value ?? "0"),
//   //     0,
//   //   );

//   //   console.log(`Total spent in last ${days} days: ${totalSpent}`);

//   //   // Step 5 — Fetch all tiers from customer_tier_and_discount_config
//   //   const tiersRes = await admin.graphql(`
//   //     #graphql
//   //     query {
//   //       metaobjects(type: "customer_tier_and_discount_config", first: 50) {
//   //         nodes {
//   //           id
//   //           tier_id:       field(key: "tier_id")       { value }
//   //           tier_name:     field(key: "tier_name")     { value }
//   //           minimum_spend: field(key: "minimum_spend") { value }
//   //           maximum_spend: field(key: "maximum_spend") { value }
//   //           status:        field(key: "status")        { value }
//   //           alternate_tier_id: field(key: "alternate_tier_id") { value }
//   //           active_tier_count: field(key: "active_tier_count") { value }
//   //         }
//   //       }
//   //     }
//   //   `);

//   //   const tiersJson = await tiersRes.json();
//   //   const tiers = tiersJson.data?.metaobjects?.nodes ?? [];

//   //   const matchedTier = tiers.find((tier: any) => {
//   //     const min = parseFloat(tier.minimum_spend?.value ?? "0");
//   //     const maxRaw = tier.maximum_spend?.value;
//   //     const max = maxRaw ? parseFloat(maxRaw) : Infinity;

//   //     return totalSpent >= min && totalSpent <= max;
//   //   });

//   //   console.log("Matched tier:", matchedTier?.tier_name?.value ?? "None");

//   //   // Step 7 — Assign or clear customer tier metafield
//   //   const prevTierRes = await admin.graphql(`
//   //   #graphql
//   //   query {
//   //     customer(id: "${customer_id}") {
//   //       metafield(namespace: "custom", key: "tier") {
//   //         value
//   //       }
//   //     }
//   //   }
//   // `);

//   //   const prevJson = await prevTierRes.json();
//   //   const previousTier = prevJson.data?.customer?.metafield?.value || "";

//   //   let tierValue = "";

//   //   if (matchedTier) {
//   //     const tierId = matchedTier.tier_id?.value;
//   //     tierValue = tierId || "";
//   //   }

//   //   const newTier = tierValue;

//   //   if (previousTier === newTier) {
//   //     console.log("No tier change → skip count update");
//   //     return new Response("OK", { status: 200 });
//   //   }

//   //   const updateTierCount = async (tierId: string, delta: number) => {
//   //     const tier = tiers.find((t) => t.tier_id?.value === tierId);

//   //     if (!tier || !tier.id) {
//   //       console.log("Skipping invalid tierId:", tierId);
//   //       return;
//   //     }

//   //     const currentCount = parseInt(tier.active_tier_count?.value ?? "0");

//   //     const newCount = Math.max(0, currentCount + delta);

//   //     await admin.graphql(
//   //       `
//   //     #graphql
//   //     mutation UpdateTierCount($id: ID!, $value: String!) {
//   //       metaobjectUpdate(
//   //         id: $id
//   //         metaobject: {
//   //           fields: [
//   //             {
//   //               key: "active_tier_count"
//   //               value: $value
//   //             }
//   //           ]
//   //         }
//   //       ) {
//   //         metaobject {
//   //           id
//   //         }
//   //         userErrors {
//   //           field
//   //           message
//   //         }
//   //       }
//   //     }
//   //   `,
//   //       {
//   //         variables: {
//   //           id: tier.id, // ⚠️ ensure you fetch metaobject id in query
//   //           value: String(newCount),
//   //         },
//   //       },
//   //     );
//   //   };
//   //   // decrement old tier
//   //   if (previousTier) {
//   //     await updateTierCount(previousTier, -1);
//   //   }

//   //   // increment new tier
//   //   if (newTier) {
//   //     await updateTierCount(newTier, +1);
//   //   }
//   //   await admin.graphql(
//   //     `
//   //     #graphql
//   //     mutation UpdateCustomerTier($input: MetafieldsSetInput!) {
//   //       metafieldsSet(metafields: [$input]) {
//   //         metafields {
//   //           id
//   //           value
//   //         }
//   //         userErrors {
//   //           field
//   //           message
//   //         }
//   //       }
//   //     }
//   //   `,
//   //     {
//   //       variables: {
//   //         input: {
//   //           ownerId: customer_id,
//   //           namespace: "custom",
//   //           key: "tier",
//   //           type: "single_line_text_field",
//   //           value: tierValue,
//   //         },
//   //       },
//   //     },
//   //   );

//   //   console.log(
//   //     "Matched tier:",
//   //     matchedTier
//   //       ? `${matchedTier.tier_name?.value} (${matchedTier.tier_id?.value})`
//   //       : "None",
//   //   );
//   const { payload } = await authenticate.flow(request);

//   const { customer_id } = payload.properties;

//   return Response.json({
//     output: {
//       customer_id,
//       current_tier: "Silver",
//       updated_tier: "Gold",
//     },
//   });
// };
export const action = async ({ request }: ActionFunctionArgs) => {
  try {
    const { payload } = await authenticate.flow(request);
    console.log("==============", JSON.stringify(payload, null, 2));
    const { customer_id } = payload.properties;

    console.log("✅ Payload received:", JSON.stringify(payload));

    return new Response(
      JSON.stringify({
        return_value: {
      customer_id,
      current_tier: "Gold",
      updated_tier: "silver",
    },
 
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("❌ Error:", error);
    throw error;
  }
};
