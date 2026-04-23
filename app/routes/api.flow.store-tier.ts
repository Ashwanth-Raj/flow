//app/routes/api.flow.store-tier.ts
import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { createInterface } from "readline";
import { Readable } from "stream";
import { db } from "../utils/firebase.server";
import { FieldValue } from "firebase-admin/firestore";
import {
  SYNC_METAOBJECT_TYPE,
  SYNC_STATUS_VALUE,
  SYNC_STAGE,
  TIER_STATUS,
  ERROR_MODULE,
} from "../enums/customer-tiers/syncMetaobject.enum";

const bucket = {
  available: 1000,
  restoreRate: 50,
  lastRefill: Date.now(),
};
let lastCost = 10;
let inFlight = 0;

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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, payload } = await authenticate.flow(request);

  const shop = payload?.shopify_domain ?? "unknown";

  runCustomerTierRebuild(admin, shop).catch((error) => {
    console.error("Background job failed:", error.message);
  });

  return new Response("Started", { status: 200 });
};

async function initializeBucket(admin: any) {
  const res = await admin.graphql(`
    #graphql
    query {
      shop {
        id
      }
    }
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

function getMaxConcurrency(): number {
  refillBucket();
  const safeAvailable = bucket.available * 0.7;
  const estimated = Math.floor(safeAvailable / Math.max(lastCost, 1));

  return Math.max(5, Math.min(estimated, 250));
}

async function hasRanToday(admin: any): Promise<boolean> {
  const today = new Date().toISOString().split("T")[0];
  const handle = `tier-sync-status-${today}`;

  const res = await admin.graphql(
    `#graphql
    query($handle: String!, $type: String!) {
      metaobjectByHandle(handle: { type: $type, handle: $handle }) {
        id
        field(key: "sync_status_value") { value }
      }
    }
  `,
    { variables: { handle, type: SYNC_METAOBJECT_TYPE.TIER_SYNC_STATUS} },
  );

  const data = await res.json();
  const existing = data.data.metaobjectByHandle;
  if (!existing) return false;

  if (existing.field?.value === "Completed" || existing.field?.value === "In Progress") {
    console.log(`Already completed today (${today}) — skipping`);
    return true;
  }
  return false;
}

async function updateSyncStatus(
  admin: any,
  {
    customerCount,
    syncedCount,
    status,
    stage,
  }: {
    customerCount: number;
    syncedCount: number;
    status: string;
    stage: string;
  },
) {
  const today = new Date().toISOString().split("T")[0];
  const handle = `tier-sync-status-${today}`;

  await admin.graphql(
    `#graphql
    mutation UpsertSyncStatus(
      $handle: MetaobjectHandleInput!
      $metaobject: MetaobjectUpsertInput!
    ) {
      metaobjectUpsert(handle: $handle, metaobject: $metaobject) {
        metaobject { id handle }
        userErrors { field message }
      }
    }
  `,
    {
      variables: {
        handle: { type: SYNC_METAOBJECT_TYPE.TIER_SYNC_STATUS, handle },
        metaobject: {
          fields: [
            { key: "customer_count", value: String(customerCount) },
            { key: "synced_count", value: String(syncedCount) },
            { key: "sync_status_value", value: status },
            { key: "sync_stage", value: stage },
            { key: "sync_updated_at", value: new Date().toISOString() },
          ],
        },
      },
    },
  );

  console.log(`Sync status updated — status: ${status} | stage: ${stage}`);
}

async function logErrorToFirebase(
  shop: string,
  customerId: string,
  err: any,
  data?: Record<string, any>,
) {
  try {
    await db.collection("error_logs").add({
      shop_id: shop,
      module: ERROR_MODULE.CUSTOMER_SYNC,
      error_message: err?.message ?? "Unknown error",
      payload: {
        customer_id: customerId,
      },
      time_stamp: FieldValue.serverTimestamp(),
      data: data ?? {},
      error_stack: err?.stack ? JSON.stringify(err.stack) : "",
    });
  } catch (logErr) {
    console.error("Failed to log error to Firebase:", logErr);
  }
}

async function saveCustomerCountToFirebase(shop: string, count: number) {
  try {
    await db.collection("stores").doc(shop).set(
      {
        total_customers: count,
        updated_at: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    console.log(`Customer count saved to Firebase - count: ${count}`);
  } catch (err) {
    console.error("Failed to save customer count to Firebase:", err);
  }
}

export async function runCustomerTierRebuild(admin: any, shop: string) {
  if (await hasRanToday(admin)) return;
  if (await isBulkRunning(admin)) {
    console.log("Bulk already running — skipping");
    return;
  }

  const startTime = Date.now();
  console.log("Job started");
  await initializeBucket(admin);

  await updateSyncStatus(admin, {
    customerCount: 0,
    syncedCount: 0,
    status: SYNC_STATUS_VALUE.IN_PROGRESS,
    stage: SYNC_STAGE.FETCH_CUST,
  });

  const operationId = await startBulkQuery(admin);
  const { url, objectCount } = await pollBulkOperation(admin, operationId);

  await saveCustomerCountToFirebase(shop, objectCount);

  await updateSyncStatus(admin, {
    customerCount: objectCount,
    syncedCount: 0,
    status: SYNC_STATUS_VALUE.IN_PROGRESS,
    stage: SYNC_STAGE.METAOBJECT_ENTRY,
  });

  const { processed, failed } = await processFromUrl(admin, url, shop);

  await updateSyncStatus(admin, {
    customerCount: objectCount,
    syncedCount: processed,
    status: "In Progress",
    stage: "METAOBJECT_ENTRY",
  });

  const timeTaken = ((Date.now() - startTime) / 1000).toFixed(2);

  console.log(`Job completed - processed: ${processed} | failed: ${failed}`);
  console.log(`Time taken: ${timeTaken} seconds`);
}

async function isBulkRunning(admin: any): Promise<boolean> {
  const res = await admin.graphql(`
    #graphql
    query {
      currentBulkOperation {
        status
      }
    }
  `);

  const data = await res.json();
  const status = data.data.currentBulkOperation?.status;
  return status === "RUNNING" || status === "CREATED";
}

async function startBulkQuery(admin: any): Promise<string> {
  const response = await admin.graphql(`
    #graphql
    mutation {
      bulkOperationRunQuery(
        query: """
        {
          customers {
            edges {
              node {
                id
                displayName
                metafield(namespace: "custom", key: "tier") {
                  value
                }
              }
            }
          }
        }
        """
      ) {
        bulkOperation {
          id
          status
        }
        userErrors {
          field
          message
        }
      }
    }
  `);

  const data = await response.json();
  const userErrors = data.data.bulkOperationRunQuery.userErrors;

  if (userErrors.length > 0) {
    throw new Error(`Bulk query error: ${JSON.stringify(userErrors)}`);
  }

  const operationId = data.data.bulkOperationRunQuery.bulkOperation.id;
  console.log(`Bulk started — operation ID: ${operationId}`);

  return operationId;
}

async function pollBulkOperation(
  admin: any,
  operationId: string,
): Promise<{ url: string; objectCount: number }> {
  while (true) {
    const response = await admin.graphql(
      `#graphql
      query($id: ID!) {
        node(id: $id) {
          ... on BulkOperation {
            id
            status
            errorCode
            url
            objectCount
          }
        }
      }
    `,
      { variables: { id: operationId } },
    );

    const data = await response.json();
    const operation = data.data.node;

    console.log(`Status: ${operation.status} | Count: ${operation.objectCount}`);

    if (operation.status === "COMPLETED") {
      console.log(`Bulk complete — ${operation.objectCount} records`);
      return { url: operation.url, objectCount: Number(operation.objectCount) };
    }

    if (operation.status === "FAILED") {
      throw new Error(`Bulk operation failed: ${operation.errorCode}`);
    }

    await sleep(2000);
  }
}

async function processFromUrl(
  admin: any,
  url: string,
  shop: string,
): Promise<{ processed: number; failed: number }> {
  const response = await fetch(url);

  if (!response.body) {
    throw new Error("No response body from bulk URL");
  }

  const nodeStream = Readable.fromWeb(response.body as any);

  const rl = createInterface({
    input: nodeStream,
    crlfDelay: Infinity,
  });

  let processed = 0;
  let failed = 0;
  const promises = new Set<Promise<void>>();

  for await (const line of rl) {
    if (!line) continue;

    let customer: any;
    try {
      customer = JSON.parse(line);
    } catch {
      console.warn("Skipping invalid line");
      continue;
    }

    if (!customer.id?.startsWith("gid://shopify/Customer")) continue;

    while (inFlight >= getMaxConcurrency() || slotsAvailable() <= 2) {
      await sleep(200);
    }

    let p: Promise<void>;
    p = upsertCustomerTierMetaobject(admin, customer)
      .then(() => {
        const numericId = customer.id.split("/").pop();
       // if (numericId === "9293644103856") throw new Error("Test error for customer_sync");
        processed++;
      })
      .catch(async (error) => {
        failed++;
        console.error(`Failed for ${customer.displayName}:`, error.message);
        const numericId = customer.id.split("/").pop();
       // await logErrorToFirebase(shop, numericId, error);
      })
      .finally(() => {
        promises.delete(p);
        inFlight--;

        const total = processed + failed;
        if (total % 100 === 0) {
          console.log(
            `Processed: ${processed} | Failed: ${failed} | In flight: ${inFlight} | Bucket: ${Math.round(bucket.available)}`,
          );
        }
      });

    inFlight++;
    promises.add(p);
  }

  await Promise.allSettled(promises);
  return { processed, failed };
}

async function upsertCustomerTierMetaobject(admin: any, customer: any) {
  const numericId = customer.id.split("/").pop();
  const handle = `customer-${numericId}`;
  const currentTier = customer.metafield?.value ?? "";
  const createdAt = new Date().toISOString();

  const response = await admin.graphql(
    `#graphql
    mutation UpsertCustomerTier(
      $handle: MetaobjectHandleInput!
      $metaobject: MetaobjectUpsertInput!
    ) {
      metaobjectUpsert(handle: $handle, metaobject: $metaobject) {
        metaobject {
          id
          handle
        }
        userErrors {
          field
          message
          code
        }
      }
    }
  `,
    {
      variables: {
        handle: {
          type: SYNC_METAOBJECT_TYPE.CUSTOMER_TIER_PROCESSING,
          handle: handle,
        },
        metaobject: {
          fields: [
            { key: "cust_id", value: numericId },
            { key: "current_tier", value: currentTier },
            { key: "updated_tier", value: "" },
            { key: "tier_status", value: TIER_STATUS.OPEN },
            { key: "retry_count", value: "0" },
            { key: "tier_created_at", value: createdAt },
          ],
        },
      },
    },
  );

  const data = await response.json();
  const errors = data.data.metaobjectUpsert.userErrors;

  if (errors.length > 0) {
    throw new Error(`userErrors: ${JSON.stringify(errors)}`);
  }

  const cost = data?.extensions?.cost;
  const throttle = cost?.throttleStatus;

  if (cost?.actualQueryCost) lastCost = cost.actualQueryCost;
  if (throttle) {
    bucket.available = throttle.currentlyAvailable;
    bucket.restoreRate = throttle.restoreRate;
    bucket.lastRefill = Date.now();
  } else {
    bucket.available = Math.max(0, bucket.available - lastCost);
  }
}
