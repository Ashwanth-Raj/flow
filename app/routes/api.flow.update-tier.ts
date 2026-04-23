// //app/routes/api.flow.update-tier.ts
// import type { ActionFunctionArgs } from "react-router";
// import { authenticate } from "../shopify.server";
// import { db } from "../utils/firebase.server";
// import { FieldValue } from "firebase-admin/firestore";
// import { assignCustomerTier } from "../utils/customer-tiers/calculate-tier";
// import { TIER_STATUS } from "../enums/customer-tiers/syncMetaobject.enum";
// import { CUSTOMER_METAFIELD } from "../enums/customer-tiers/metafieldNamespaceKey.enum";

// const CONCURRENCY = 5;
// const MAX_RETRIES = 3;
// const RETRY_DELAY_MS = 1000;

// const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

// async function logErrorToFirebase(
//   shop: string,
//   cust_id: any,
//   err: any,
//   data?: Record<string, any>,
// ) {
//   try {
//     await db.collection("error_logs").add({
//       shop_id: shop,
//       module: "CUSTOMER_UPDATE",
//       error_message: err?.message ?? "Unknown error",
//       payload: {
//         customer_id: cust_id,
//       },
//       time_stamp: FieldValue.serverTimestamp(),
//       data: data ?? {},
//       error_stack: err?.stack ? JSON.stringify(err.stack) : "",
//     });
//   } catch (logErr) {
//     console.error("Failed to log error to Firebase:", logErr);
//   }
// }

// function parseFields(fields: { key: string; value: string | null }[]) {
//   return Object.fromEntries(fields.map((f) => [f.key, f.value ?? null]));
// }

// function isTransientError(err: any): boolean {
//   const msg = (err?.message ?? "").toLowerCase();
//   return (
//     msg.includes("execution expired") ||
//     msg.includes("timeout") ||
//     msg.includes("throttled")
//   );
// }

// async function gql(admin: any, query: string, variables: any): Promise<any> {
//   let lastErr: any;

//   for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
//     try {
//       const res = await admin.graphql(query, { variables });
//       const json = await res.json();

//       // ── ADD THIS ──────────────────────────────────────────────
//       const cost = json?.extensions?.cost;
//       if (cost) {
//         console.log(
//           `[COST] requested: ${cost.requestedQueryCost} | actual: ${cost.actualQueryCost} | available: ${cost.throttleStatus?.currentlyAvailable} | restore: ${cost.throttleStatus?.restoreRate}`,
//         );
//       }
//       // ─────────────────────────────────────────────────────────

//       const hasTransientError = json.errors?.some(
//         (e: any) => e.extensions?.code === "THROTTLED" || isTransientError(e),
//       );

//       if (!hasTransientError) return json;

//       lastErr = new Error(json.errors?.[0]?.message ?? "Transient GQL error");
//     } catch (err: any) {
//       lastErr = err;
//       if (!isTransientError(err)) throw err;
//     }

//     const waitMs = attempt * RETRY_DELAY_MS;
//     console.warn(
//       `Transient error — retrying in ${waitMs}ms (attempt ${attempt}/${MAX_RETRIES}): ${lastErr?.message}`,
//     );
//     await sleep(waitMs);
//   }

//   throw new Error(`Max retries exceeded: ${lastErr?.message}`);
// }

// async function updateMetaobjectFields(
//   admin: any,
//   id: string,
//   fields: { key: string; value: string }[],
// ) {
//   const result = await gql(
//     admin,
//     `#graphql
//     mutation UpdateMetaobject($id: ID!, $metaobject: MetaobjectUpdateInput!) {
//       metaobjectUpdate(id: $id, metaobject: $metaobject) {
//         metaobject { id }
//         userErrors { field message }
//       }
//     }`,
//     { id, metaobject: { fields } },
//   );

//   const errors = result.data?.metaobjectUpdate?.userErrors ?? [];
//   if (errors.length > 0) {
//     throw new Error(`metaobjectUpdate failed: ${JSON.stringify(errors)}`);
//   }
// }

// async function deleteMetaobject(admin: any, id: string) {
//   const result = await gql(
//     admin,
//     `#graphql
//     mutation DeleteMetaobject($id: ID!) {
//       metaobjectDelete(id: $id) {
//         deletedId
//         userErrors { field message }
//       }
//     }`,
//     { id },
//   );

//   const errors = result.data?.metaobjectDelete?.userErrors ?? [];
//   if (errors.length > 0) {
//     throw new Error(`metaobjectDelete failed: ${JSON.stringify(errors)}`);
//   }
// }

// async function getSyncStatusId(admin: any): Promise<string | null> {
//   const today = new Date();
//   const dateStr = today.toISOString().split("T")[0];
//   const handle = `tier-sync-status-${dateStr}`;

//   const result = await gql(
//     admin,
//     `#graphql
//     query GetSyncStatusByHandle($handle: String!) {
//       metaobjectByHandle(handle: { type: "tier_sync_status", handle: $handle }) {
//         id
//         fields { key value }
//       }
//     }`,
//     { handle },
//   );

//   return result.data?.metaobjectByHandle?.id ?? null;
// }

// async function setSyncStatus(admin: any, syncStatusId: string, status: string) {
//   await updateMetaobjectFields(admin, syncStatusId, [
//     { key: "sync_status_value", value: status },
//     { key: "sync_updated_at", value: new Date().toISOString() },
//   ]);
// }

// async function updateCustomerTierMetafield(
//   admin: any,
//   customerId: string,
//   updatedTier: string,
// ) {
//   const customerGid = customerId.startsWith("gid://")
//     ? customerId
//     : `gid://shopify/Customer/${customerId}`;

//   const result = await gql(
//     admin,
//     `#graphql
//     mutation UpdateCustomerTierMetafield($input: CustomerInput!) {
//       customerUpdate(input: $input) {
//         customer { id }
//         userErrors { field message }
//       }
//     }`,
//     {
//       input: {
//         id: customerGid,
//         metafields: [
//           {
//             namespace: CUSTOMER_METAFIELD.NAMESPACE,
//             key: CUSTOMER_METAFIELD.KEY,
//             value: updatedTier,
//             type: "single_line_text_field",
//           },
//         ],
//       },
//     },
//   );

//   const errors = result.data?.customerUpdate?.userErrors ?? [];
//   if (errors.length > 0) {
//     throw new Error(
//       `customerUpdate metafield failed: ${JSON.stringify(errors)}`,
//     );
//   }
// }

// async function processEdge(
//   admin: any,
//   edge: any,
//   shop: string,
//   counters: {
//     processedCount: number;
//     failedCount: number;
//     deletedCount: number;
//     skippedCount: number;
//   },
// ) {
//   const { id, fields: rawFields } = edge.node;
//   const fields = parseFields(rawFields);

//   if (!fields.cust_id) {
//     console.warn(`Skipping ${id} — missing cust_id`);
//     await deleteMetaobject(admin, id).catch(() => {});
//     counters.skippedCount++;
//     counters.deletedCount++;
//     return;
//   }

//   try {
//     try {
//       await updateMetaobjectFields(admin, id, [
//         { key: "tier_status", value: TIER_STATUS.IN_PROGRESS },
//       ]);
//     } catch (err: any) {
//       if (err.message?.includes("Record not found")) {
//         console.log(`Skipping ${id} — already deleted by another run`);
//         counters.skippedCount++;
//         return;
//       }
//       throw err;
//     }

//     // if (fields.cust_id === "9293819674800" || fields.cust_id === "9293814366384") {
//     //   throw new Error("Testing Firebase failure log");
//     // }
//     const tierResult = await assignCustomerTier({
//       admin,
//       customerId: fields.cust_id,
//     });

//     console.log(
//       `[CUSTOMER ${fields.cust_id}] tier: ${tierResult.updatedTier} | spend: ${tierResult.aggregatedSpend}`,
//     );

//     await updateMetaobjectFields(admin, id, [
//       { key: "current_tier", value: tierResult.currentTier ?? "" },
//       { key: "updated_tier", value: tierResult.updatedTier ?? "" },
//       { key: "tier_status", value: TIER_STATUS.COMPLETED },
//     ]);

//     if (tierResult.updatedTier) {
//       await updateCustomerTierMetafield(
//         admin,
//         fields.cust_id,
//         tierResult.updatedTier,
//       );
//     }

//     await deleteMetaobject(admin, id).catch(() => {});
//     counters.processedCount++;
//     counters.deletedCount++;
//     console.log(`Processed customer ${fields.cust_id}`);
//   } catch (err: any) {
//     counters.failedCount++;
//     const retryCount = Number(fields.retry_count ?? 0);

//     if (retryCount >= 2) {
//       await updateMetaobjectFields(admin, id, [
//         { key: "tier_status", value: TIER_STATUS.IN_PROGRESS },
//       ]).catch(() => {});

//       await logErrorToFirebase(shop, fields.cust_id, err, {
//         retry_count: retryCount + 1,
//         metaobject_id: id,
//         tier_status: fields.tier_status ?? null,
//         current_tier: fields.current_tier ?? null,
//       });

//       await deleteMetaobject(admin, id).catch((deleteErr) => {
//         console.error(
//           `Failed to delete metaobject ${id} after max retries:`,
//           deleteErr,
//         );
//       });
//       counters.deletedCount++;
//       console.log(
//         `Max retries for customer ${fields.cust_id} — logged to Firebase`,
//       );
//     } else {
//       await updateMetaobjectFields(admin, id, [
//         { key: "retry_count", value: String(retryCount + 1) },
//         { key: "tier_status", value: TIER_STATUS.IN_PROGRESS },
//       ]).catch(() => {});
//       console.log(
//         `Retry ${retryCount + 1}/3 queued for customer ${fields.cust_id}`,
//       );
//     }
//   }
// }

// export async function runSync(admin: any, shop: string) {
//   const startTime = Date.now();
//   console.log(
//     `[SYNC START] concurrency: ${CONCURRENCY} | time: ${new Date().toISOString()}`,
//   );

//   const counters = {
//     processedCount: 0,
//     failedCount: 0,
//     deletedCount: 0,
//     skippedCount: 0,
//   };

//   const syncStatusId = await getSyncStatusId(admin);
//   if (!syncStatusId) {
//     console.warn(
//       "No sync_status metaobject found for today — skipping status updates",
//     );
//   }

//   const response = await gql(
//     admin,
//     `#graphql
//     query GetPendingTiers {
//       metaobjects(type: "customer_tier_processing", first: 250) {
//         edges {
//           node {
//             id
//             fields { key value }
//           }
//         }
//       }
//     }`,
//     {},
//   );

//   if (!response.data?.metaobjects) {
//     console.error("Malformed response from Shopify", response);
//     return;
//   }

//   const edges = response.data.metaobjects.edges ?? [];
//   console.log(`Processing ${edges.length} entries`);

//   if (edges.length === 0) {
//     console.log("MetaObject is empty — marking sync as Complete");
//     if (syncStatusId) {
//       await setSyncStatus(admin, syncStatusId, "Complete").catch((err) => {
//         console.error("Failed to update sync status to Complete:", err);
//       });
//     }
//     return;
//   }

//   for (let i = 0; i < edges.length; i += CONCURRENCY) {
//     const chunk = edges.slice(i, i + CONCURRENCY);
//     await Promise.all(
//       chunk.map((edge) => processEdge(admin, edge, shop, counters)),
//     );
//   }

//   // const totalMs = Date.now() - startTime;
//   // console.log(
//   //   `Done — processed: ${counters.processedCount}, failed: ${counters.failedCount}, ` +
//   //     `deleted: ${counters.deletedCount}, skipped: ${counters.skippedCount} | ` +
//   //     `Time: ${(totalMs / 1000).toFixed(2)}s (${totalMs}ms)`,
//   // );
//   const totalMs = Date.now() - startTime;
//   console.log(
//     `[SYNC DONE] concurrency: ${CONCURRENCY} | customers: ${counters.processedCount} | failed: ${counters.failedCount} | time: ${(totalMs / 1000).toFixed(2)}s | avg per customer: ${(totalMs / counters.processedCount).toFixed(0)}ms`,
//   );
// }

// export async function action({ request }: ActionFunctionArgs) {
//   const { admin, payload } = await authenticate.flow(request);

//   runSync(admin, payload?.shopify_domain ?? "unknown").catch((err) => {
//     console.error("runSync failed:", err);
//   });

//   return new Response(JSON.stringify({ ok: true }), {
//     status: 200,
//     headers: { "Content-Type": "application/json" },
//   });
// }

//app/routes/api.flow.update-tier.ts
import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { db } from "../utils/firebase.server";
import { FieldValue } from "firebase-admin/firestore";
import { assignCustomerTier } from "../utils/customer-tiers/calculate-tier";
import { TIER_STATUS } from "../enums/customer-tiers/syncMetaobject.enum";
import { CUSTOMER_METAFIELD } from "../enums/customer-tiers/metafieldNamespaceKey.enum";

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

const bucket = {
  available: 1000,
  restoreRate: 50,
  lastRefill: Date.now(),
};
let lastCost = 10;
let inFlight = 0;

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

function refillBucket() {
  const now = Date.now();
  bucket.available = Math.min(
    20000,
    bucket.available + ((now - bucket.lastRefill) / 1000) * bucket.restoreRate,
  );
  bucket.lastRefill = now;
}

function slotsAvailable() {
  refillBucket();
  return Math.floor(bucket.available / Math.max(lastCost, 1));
}

function getMaxConcurrency(): number {
  refillBucket();
  const safeAvailable = bucket.available * 0.3;
  const estimated = Math.floor(safeAvailable / Math.max(lastCost, 1));
  return Math.max(3, Math.min(estimated, 25));
}

async function initializeBucket(admin: any) {
  const res = await admin.graphql(`
    #graphql
    query { shop { id } }
  `);
  const data = await res.json();
  const throttle = data?.extensions?.cost?.throttleStatus;
  if (throttle) {
    bucket.available = throttle.currentlyAvailable;
    bucket.restoreRate = throttle.restoreRate;
    bucket.lastRefill = Date.now();
    console.log(
      `Bucket initialized — available: ${bucket.available} | restoreRate: ${bucket.restoreRate}`,
    );
  }
}

async function logErrorToFirebase(
  shop: string,
  cust_id: any,
  err: any,
  data?: Record<string, any>,
) {
  try {
    await db.collection("error_logs").add({
      shop_id: shop,
      module: "CUSTOMER_UPDATE",
      error_message: err?.message ?? "Unknown error",
      payload: {
        customer_id: cust_id,
      },
      time_stamp: FieldValue.serverTimestamp(),
      data: data ?? {},
      error_stack: err?.stack ? JSON.stringify(err.stack) : "",
    });
  } catch (logErr) {
    console.error("Failed to log error to Firebase:", logErr);
  }
}

function parseFields(fields: { key: string; value: string | null }[]) {
  return Object.fromEntries(fields.map((f) => [f.key, f.value ?? null]));
}

function isTransientError(err: any): boolean {
  const msg = (err?.message ?? "").toLowerCase();
  return (
    msg.includes("execution expired") ||
    msg.includes("timeout") ||
    msg.includes("throttled")
  );
}

async function gql(admin: any, query: string, variables: any): Promise<any> {
  let lastErr: any;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await admin.graphql(query, { variables });
      const json = await res.json();

      const cost = json?.extensions?.cost;
      if (cost) {
        if (cost.actualQueryCost) lastCost = cost.actualQueryCost;
        if (cost.throttleStatus) {
          bucket.available = cost.throttleStatus.currentlyAvailable;
          bucket.restoreRate = cost.throttleStatus.restoreRate;
          bucket.lastRefill = Date.now();
        } else {
          bucket.available = Math.max(0, bucket.available - lastCost);
        }
      }

      const hasTransientError = json.errors?.some(
        (e: any) => e.extensions?.code === "THROTTLED" || isTransientError(e),
      );

      if (!hasTransientError) return json;

      lastErr = new Error(json.errors?.[0]?.message ?? "Transient GQL error");
    } catch (err: any) {
      lastErr = err;
      if (!isTransientError(err)) throw err;
    }

    const waitMs = attempt * RETRY_DELAY_MS;
    console.warn(
      `Transient error — retrying in ${waitMs}ms (attempt ${attempt}/${MAX_RETRIES}): ${lastErr?.message}`,
    );
    await sleep(waitMs);
  }

  throw new Error(`Max retries exceeded: ${lastErr?.message}`);
}

async function updateMetaobjectFields(
  admin: any,
  id: string,
  fields: { key: string; value: string }[],
) {
  const result = await gql(
    admin,
    `#graphql
    mutation UpdateMetaobject($id: ID!, $metaobject: MetaobjectUpdateInput!) {
      metaobjectUpdate(id: $id, metaobject: $metaobject) {
        metaobject { id }
        userErrors { field message }
      }
    }`,
    { id, metaobject: { fields } },
  );

  const errors = result.data?.metaobjectUpdate?.userErrors ?? [];
  if (errors.length > 0) {
    throw new Error(`metaobjectUpdate failed: ${JSON.stringify(errors)}`);
  }
}

async function deleteMetaobject(admin: any, id: string) {
  const result = await gql(
    admin,
    `#graphql
    mutation DeleteMetaobject($id: ID!) {
      metaobjectDelete(id: $id) {
        deletedId
        userErrors { field message }
      }
    }`,
    { id },
  );

  const errors = result.data?.metaobjectDelete?.userErrors ?? [];
  if (errors.length > 0) {
    throw new Error(`metaobjectDelete failed: ${JSON.stringify(errors)}`);
  }
}

async function getSyncStatusId(admin: any): Promise<string | null> {
  const today = new Date();
  const dateStr = today.toISOString().split("T")[0];
  const handle = `tier-sync-status-${dateStr}`;

  const result = await gql(
    admin,
    `#graphql
    query GetSyncStatusByHandle($handle: String!) {
      metaobjectByHandle(handle: { type: "tier_sync_status", handle: $handle }) {
        id
        fields { key value }
      }
    }`,
    { handle },
  );

  return result.data?.metaobjectByHandle?.id ?? null;
}

async function setSyncStatus(admin: any, syncStatusId: string, status: string) {
  await updateMetaobjectFields(admin, syncStatusId, [
    { key: "sync_status_value", value: status },
    { key: "sync_updated_at", value: new Date().toISOString() },
  ]);
}

async function updateCustomerTierMetafield(
  admin: any,
  customerId: string,
  updatedTier: string,
) {
  const customerGid = customerId.startsWith("gid://")
    ? customerId
    : `gid://shopify/Customer/${customerId}`;

  const result = await gql(
    admin,
    `#graphql
    mutation UpdateCustomerTierMetafield($input: CustomerInput!) {
      customerUpdate(input: $input) {
        customer { id }
        userErrors { field message }
      }
    }`,
    {
      input: {
        id: customerGid,
        metafields: [
          {
            namespace: CUSTOMER_METAFIELD.NAMESPACE,
            key: CUSTOMER_METAFIELD.KEY,
            value: updatedTier,
            type: "single_line_text_field",
          },
        ],
      },
    },
  );

  const errors = result.data?.customerUpdate?.userErrors ?? [];
  if (errors.length > 0) {
    throw new Error(
      `customerUpdate metafield failed: ${JSON.stringify(errors)}`,
    );
  }
}

async function processEdge(
  admin: any,
  edge: any,
  shop: string,
  counters: {
    processedCount: number;
    failedCount: number;
    deletedCount: number;
    skippedCount: number;
  },
) {
  const { id, fields: rawFields } = edge.node;
  const fields = parseFields(rawFields);

  if (!fields.cust_id) {
    console.warn(`Skipping ${id} — missing cust_id`);
    await deleteMetaobject(admin, id).catch(() => {});
    counters.skippedCount++;
    counters.deletedCount++;
    return;
  }

  try {
    try {
      await updateMetaobjectFields(admin, id, [
        { key: "tier_status", value: TIER_STATUS.IN_PROGRESS },
      ]);
    } catch (err: any) {
      if (err.message?.includes("Record not found")) {
        console.log(`Skipping ${id} — already deleted by another run`);
        counters.skippedCount++;
        return;
      }
      throw err;
    }

    const tierResult = await assignCustomerTier({
      admin,
      customerId: fields.cust_id,
    });

    console.log(
      `[CUSTOMER ${fields.cust_id}] tier: ${tierResult.updatedTier} | spend: ${tierResult.aggregatedSpend}`,
    );

    await updateMetaobjectFields(admin, id, [
      { key: "current_tier", value: tierResult.currentTier ?? "" },
      { key: "updated_tier", value: tierResult.updatedTier ?? "" },
      { key: "tier_status", value: TIER_STATUS.COMPLETED },
    ]);

    if (tierResult.updatedTier) {
      await updateCustomerTierMetafield(
        admin,
        fields.cust_id,
        tierResult.updatedTier,
      );
    }

    await deleteMetaobject(admin, id).catch(() => {});
    counters.processedCount++;
    counters.deletedCount++;
    console.log(`Processed customer ${fields.cust_id}`);
  } catch (err: any) {
    counters.failedCount++;
    const retryCount = Number(fields.retry_count ?? 0);

    if (retryCount >= 2) {
      // ── already in_progress from the top — no need to update again ────────
      await logErrorToFirebase(shop, fields.cust_id, err, {
        retry_count: retryCount + 1,
        metaobject_id: id,
        tier_status: fields.tier_status ?? null,
        current_tier: fields.current_tier ?? null,
      });

      await deleteMetaobject(admin, id).catch((deleteErr) => {
        console.error(
          `Failed to delete metaobject ${id} after max retries:`,
          deleteErr,
        );
      });
      counters.deletedCount++;
      console.log(
        `Max retries for customer ${fields.cust_id} — logged to Firebase`,
      );
    } else {
      await updateMetaobjectFields(admin, id, [
        { key: "retry_count", value: String(retryCount + 1) },
        { key: "tier_status", value: TIER_STATUS.IN_PROGRESS },
      ]).catch(() => {});
      console.log(
        `Retry ${retryCount + 1}/3 queued for customer ${fields.cust_id}`,
      );
    }
  }
}

export async function runSync(admin: any, shop: string) {
  const startTime = Date.now();
  console.log(`[SYNC START] mode: dynamic | time: ${new Date().toISOString()}`);

  const counters = {
    processedCount: 0,
    failedCount: 0,
    deletedCount: 0,
    skippedCount: 0,
  };

  await initializeBucket(admin);

  const syncStatusId = await getSyncStatusId(admin);
  if (!syncStatusId) {
    console.warn(
      "No sync_status metaobject found for today — skipping status updates",
    );
  }

  const response = await gql(
    admin,
    `#graphql
    query GetPendingTiers {
      metaobjects(type: "customer_tier_processing", first: 250) {
        edges {
          node {
            id
            fields { key value }
          }
        }
      }
    }`,
    {},
  );

  if (!response.data?.metaobjects) {
    console.error("Malformed response from Shopify", response);
    return;
  }

  const edges = response.data.metaobjects.edges ?? [];
  console.log(`Processing ${edges.length} entries`);

  if (edges.length === 0) {
    console.log("MetaObject is empty — marking sync as Complete");
    if (syncStatusId) {
      await setSyncStatus(admin, syncStatusId, "Complete").catch((err) => {
        console.error("Failed to update sync status to Complete:", err);
      });
    }
    return;
  }

  // ── For loop like Cron 1 with dynamic concurrency ─────────────────────────
  const promises = new Set<Promise<void>>();

  for (const edge of edges) {
    while (inFlight >= getMaxConcurrency() || slotsAvailable() <= 2) {
      await sleep(200);
    }

    let p: Promise<void>;
    p = processEdge(admin, edge, shop, counters).finally(() => {
      promises.delete(p);
      inFlight--;

      // ── ADD THIS ──────────────────────────────────────────────
      const total = counters.processedCount + counters.failedCount;
      if (total % 50 === 0) {
        console.log(
          `Processed: ${counters.processedCount} | Failed: ${counters.failedCount} | In flight: ${inFlight} | Bucket: ${Math.round(bucket.available)}`,
        );
      }
      // ─────────────────────────────────────────────────────────
    });

    inFlight++;
    promises.add(p);
  }

  await Promise.allSettled(promises);

  const totalMs = Date.now() - startTime;
  console.log(
    `[SYNC DONE] mode: dynamic | customers: ${counters.processedCount} | failed: ${counters.failedCount} | ` +
      `deleted: ${counters.deletedCount} | skipped: ${counters.skippedCount} | ` +
      `time: ${(totalMs / 1000).toFixed(2)}s | avg per customer: ${counters.processedCount > 0 ? (totalMs / counters.processedCount).toFixed(0) : "N/A"}ms`,
  );
}

export async function action({ request }: ActionFunctionArgs) {
  const { admin, payload } = await authenticate.flow(request);

  runSync(admin, payload?.shopify_domain ?? "unknown").catch((err) => {
    console.error("runSync failed:", err);
  });

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
