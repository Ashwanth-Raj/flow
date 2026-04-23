// import { METAOBJECT_TYPE } from "../../enums/customer-tiers/metaobjectType.enum";
// import {
//   APP_CONFIG_FIELDS,
//   APP_CONFIG_KEY,
//   COMMON_FIELDS,
//   CUSTOMER_TIER_FIELDS,
//   ORDER_HISTORY_LOG_FIELDS,
// } from "../../enums/customer-tiers/metaobjectField.enum";

// import { ORDER_DURATION } from "../../enums/customer-tiers/orderDuration.enum";
// import { STATUS } from "../../enums/customer-tiers/tierStatus.enum";
// import { CUSTOMER_METAFIELD } from "../../enums/customer-tiers/metafieldNamespaceKey.enum";

import { METAOBJECT_TYPE } from "../../enums/customer-tiers/metaobjectType.enum";
import {
  APP_CONFIG_FIELDS,
  APP_CONFIG_KEY,
  COMMON_FIELDS,
  CUSTOMER_TIER_FIELDS,
  ORDER_HISTORY_LOG_FIELDS,
} from "../../enums/customer-tiers/metaobjectField.enum";
import { ORDER_DURATION } from "../../enums/customer-tiers/orderDuration.enum";
import { STATUS } from "../../enums/customer-tiers/tierStatus.enum";
import { CUSTOMER_METAFIELD } from "../../enums/customer-tiers/metafieldNamespaceKey.enum";

type TierEntry = {
  id: string;
  tier_id: string | null;
  tier_name: string | null;
  min_spend: number;
  max_spend: number | null;
  status: STATUS | null;
};

type OrderHistoryEntry = {
  handle: string;
  datetime: Date;
  subtotalAmount: number;
  taxAmount: number;
  shippingAmount: number;
  refundedSubtotalAmount: number;
  refundedTaxAmount: number;
  refundedShippingAmount: number;
};

type GlobalSettings = {
  include_taxes: boolean;
  include_shipping: boolean;
  allow_downgrade: boolean;
};

export type AssignCustomerTierResult = {
  customerId: string;
  currentTier: string | null;
  updatedTier: string | "none";
  aggregatedSpend: number;
  error?: string;
};
const TIER_CONFIG_TYPE = METAOBJECT_TYPE.TIER_CONFIG;
const APP_CONFIG_TYPE = METAOBJECT_TYPE.APP_CONFIG;
const ORDER_HISTORY_LOG_TYPE = METAOBJECT_TYPE.ORDER_HISTORY_LOG;
const PAGE_SIZE = 250;

/**
 * Extracts the raw string value from a metaobject field, handling various formats.
 * @param fields - Array of field objects from a metaobject.
 * @param fieldKey - The key of the field to extract.
 * @returns The raw string value of the field, or an empty string if not found or invalid.
 */
function metaobjectFieldRaw(
  fields: { key: string; value?: string | null; jsonValue?: unknown }[],
  fieldKey: string,
): string {
  const field = fields.find((f) => f.key === fieldKey);
  if (!field) return "";
  const str = typeof field.value === "string" ? field.value.trim() : "";
  if (str) return str;
  const json = field.jsonValue;
  if (json == null) return "";
  if (typeof json === "string") return json.trim();
  if (typeof json === "number" && Number.isFinite(json))
    return new Date(json).toISOString();
  if (typeof json === "object" && json !== null) {
    const obj = json as Record<string, unknown>;
    if (typeof obj.value === "string" && obj.value.trim())
      return obj.value.trim();
    if (typeof obj.date === "string" && obj.date.trim()) return obj.date.trim();
    if (typeof obj.id === "string" && obj.id.includes("Customer"))
      return obj.id.trim();
  }
  try {
    return JSON.stringify(json);
  } catch {
    return "";
  }
}

/**
 * Parses a date string in the format YYYY_MM_DD_HHMMSS into a Date object.
 * @param value - The date string to parse.
 * @returns The parsed Date object, or null if the format is invalid.
 */
function parseOrderMonthDatetime(value: string): Date | null {
  const parts = value.trim().split("_");
  if (parts.length < 4) return null;
  const [year, month, day, timeDigits] = parts;
  if (
    !/^\d{4}$/.test(year) ||
    !/^\d{2}$/.test(month) ||
    !/^\d{2}$/.test(day) ||
    !/^\d{6}$/.test(timeDigits)
  )
    return null;
  return new Date(
    `${year}-${month}-${day}T${timeDigits.slice(0, 2)}:${timeDigits.slice(2, 4)}:${timeDigits.slice(4, 6)}Z`,
  );
}

/**
 * Extracts and parses the order creation datetime from metaobject fields.
 * @param fields - Array of field objects from the order history metaobject.
 * @returns The parsed Date object, or null if parsing fails.
 */
function orderEntryDatetime(
  fields: { key: string; value?: string | null; jsonValue?: unknown }[],
): Date | null {
  let raw = metaobjectFieldRaw(
    fields,
    ORDER_HISTORY_LOG_FIELDS.ORDER_CREATED_AT,
  );
  if (!raw) return null;
  if (raw.startsWith("{")) {
    try {
      const p = JSON.parse(raw) as { value?: string; date?: string };
      raw = p?.value?.trim() || p?.date?.trim() || raw;
    } catch {}
  }
  const ms = Date.parse(raw);
  if (Number.isFinite(ms)) return new Date(ms);
  const fromUnderscore = parseOrderMonthDatetime(raw);
  if (fromUnderscore) return fromUnderscore;
  const fb = new Date(raw);
  return Number.isFinite(fb.getTime()) ? fb : null;
}

/**
 * Checks if a metaobject edge matches the given customer ID.
 * @param handle - The handle of the metaobject.
 * @param fields - Array of field objects from the metaobject.
 * @param plainCustomerId - The plain customer ID (without gid prefix).
 * @param customerGid - The full customer GID.
 * @returns True if the edge matches the customer, false otherwise.
 */
function edgeMatchesCustomer(
  handle: string | null | undefined,
  fields: { key: string; value?: string | null; jsonValue?: unknown }[],
  plainCustomerId: string,
  customerGid: string,
): boolean {
  let idFromField = metaobjectFieldRaw(
    fields,
    ORDER_HISTORY_LOG_FIELDS.CUSTOMER_ID,
  );
  if (idFromField.startsWith("{")) {
    try {
      const p = JSON.parse(idFromField) as { value?: string; id?: string };
      idFromField = p?.id?.trim() || p?.value?.trim() || idFromField;
    } catch {}
  }
  const gidTail = customerGid.replace(/^gid:\/\/shopify\/Customer\//, "");
  if (idFromField) {
    if (idFromField === customerGid) return true;
    const tail = idFromField.replace(/^gid:\/\/shopify\/Customer\//, "");
    if (
      tail === plainCustomerId ||
      tail === gidTail ||
      idFromField === plainCustomerId
    )
      return true;
  }
  const h = typeof handle === "string" ? handle : "";
  return h === plainCustomerId || h.startsWith(`${plainCustomerId}_`);
}

/**
 * Fetches all edges for a given metaobject type using pagination.
 * @param admin - The Shopify admin API client.
 * @param type - The metaobject type to fetch.
 * @returns An array of all edges for the type.
 */
async function fetchAllEdgesForType(admin: any, type: string): Promise<any[]> {
  const all: any[] = [];
  let hasNextPage = true;
  let after: string | null = null;
  while (hasNextPage) {
    const res: any = await admin.graphql(
      `query MetaobjectsPage($type: String!, $first: Int!, $after: String) {
        metaobjects(type: $type, first: $first, after: $after) {
          edges { node { id fields { key value jsonValue } } }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      { variables: { type, first: PAGE_SIZE, after } },
    );
    const body: any = await res.json();
    all.push(...(body.data?.metaobjects?.edges ?? []));
    hasNextPage = body.data?.metaobjects?.pageInfo?.hasNextPage ?? false;
    after = body.data?.metaobjects?.pageInfo?.endCursor ?? null;
  }
  return all;
}

/**
 * Fetches order history entries by querying with multiple search queries.
 * @param admin - The Shopify admin API client.
 * @param queries - Array of search queries to use.
 * @returns An array of unique order history edges.
 */
async function fetchOrderHistoryByQueries(
  admin: any,
  queries: string[],
): Promise<any[]> {
  const byId = new Map<string, any>();
  for (const query of queries) {
    let hasNextPage = true;
    let cursor: string | null = null;
    while (hasNextPage) {
      const res: any = await admin.graphql(
        `query GetCustomerOrderEntries($type: String!, $query: String!, $first: Int!, $after: String) {
          metaobjects(type: $type, first: $first, after: $after, query: $query) {
            edges { node { id handle fields { key value jsonValue } } }
            pageInfo { hasNextPage endCursor }
          }
        }`,
        {
          variables: {
            type: ORDER_HISTORY_LOG_TYPE,
            query,
            first: PAGE_SIZE,
            after: cursor,
          },
        },
      );
      const body: any = await res.json();
      for (const edge of body.data?.metaobjects?.edges ?? []) {
        const id = edge?.node?.id;
        if (typeof id === "string" && id && !byId.has(id)) byId.set(id, edge);
      }
      hasNextPage = body.data?.metaobjects?.pageInfo?.hasNextPage ?? false;
      cursor = body.data?.metaobjects?.pageInfo?.endCursor ?? null;
    }
  }
  return Array.from(byId.values());
}

/**
 * Fetches order history entries by scanning all entries and filtering by customer.
 * @param admin - The Shopify admin API client.
 * @param plainCustomerId - The plain customer ID.
 * @param customerGid - The full customer GID.
 * @param maxPages - Maximum number of pages to scan (default 50).
 * @returns An array of matching order history edges.
 */
async function fetchOrderHistoryByScan(
  admin: any,
  plainCustomerId: string,
  customerGid: string,
  maxPages = 50,
): Promise<any[]> {
  const results: any[] = [];
  const seen = new Set<string>();
  let hasNextPage = true;
  let cursor: string | null = null;
  let pages = 0;
  while (hasNextPage && pages < maxPages) {
    const res: any = await admin.graphql(
      `query ScanOrderHistoryLogs($type: String!, $first: Int!, $after: String) {
        metaobjects(type: $type, first: $first, after: $after) {
          edges { node { id handle fields { key value jsonValue } } }
          pageInfo { hasNextPage endCursor }
        }
      }`,
      {
        variables: {
          type: ORDER_HISTORY_LOG_TYPE,
          first: PAGE_SIZE,
          after: cursor,
        },
      },
    );
    const body: any = await res.json();
    if (body.errors?.length) break;
    for (const edge of body.data?.metaobjects?.edges ?? []) {
      const id = edge?.node?.id;
      if (typeof id !== "string" || !id || seen.has(id)) continue;
      if (
        !edgeMatchesCustomer(
          edge.node.handle,
          edge.node.fields,
          plainCustomerId,
          customerGid,
        )
      )
        continue;
      seen.add(id);
      results.push(edge);
    }
    hasNextPage = body.data?.metaobjects?.pageInfo?.hasNextPage ?? false;
    cursor = body.data?.metaobjects?.pageInfo?.endCursor ?? null;
    pages++;
  }
  return results;
}

/**
 * Parses app configuration edges into a key-value map.
 * @param edges - Array of app config metaobject edges.
 * @returns A record mapping config keys to their values.
 */
function parseAppConfigMap(edges: any[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const edge of edges) {
    const fields = edge.node.fields;
    const key = fields.find((f: any) => f.key === APP_CONFIG_FIELDS.KEY)?.value;
    const val = fields.find(
      (f: any) => f.key === APP_CONFIG_FIELDS.VALUE,
    )?.value;
    if (key) map[key] = val ?? "";
  }
  return map;
}

/**
 * Parses global settings from the app config map.
 * @param map - The app config key-value map.
 * @returns The parsed global settings with defaults.
 */
function parseGlobalSettings(map: Record<string, string>): GlobalSettings {
  const defaults: GlobalSettings = {
    include_taxes: true,
    include_shipping: true,
    allow_downgrade: true,
  };
  const raw = map[APP_CONFIG_KEY.GLOBAL_SETTINGS];
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw);
    const inner = typeof parsed === "string" ? JSON.parse(parsed) : parsed;
    return {
      include_taxes:
        typeof inner.include_taxes === "boolean"
          ? inner.include_taxes
          : defaults.include_taxes,
      include_shipping:
        typeof inner.include_shipping === "boolean"
          ? inner.include_shipping
          : defaults.include_shipping,
      allow_downgrade:
        typeof inner.allow_downgrade === "boolean"
          ? inner.allow_downgrade
          : defaults.allow_downgrade,
    };
  } catch {
    return defaults;
  }
}

/**
 * Parses the order duration from the app config map.
 * @param map - The app config key-value map.
 * @returns The parsed order duration enum value.
 */
function parseOrderDuration(map: Record<string, string>): ORDER_DURATION {
  let raw = map[APP_CONFIG_KEY.ORDER_DURATION] ?? ORDER_DURATION.LAST_30_DAYS;
  try {
    raw = JSON.parse(raw).order_duration ?? raw;
  } catch {
    /* plain string */
  }
  return Object.values(ORDER_DURATION).includes(raw as ORDER_DURATION)
    ? (raw as ORDER_DURATION)
    : ORDER_DURATION.LAST_30_DAYS;
}

/**
 * Parses tier configuration edges into TierEntry objects.
 * @param edges - Array of tier config metaobject edges.
 * @returns An array of parsed TierEntry objects.
 */
function parseTierEntries(edges: any[]): TierEntry[] {
  return edges.map((edge: any) => {
    const fields = edge.node.fields;
    const get = (key: string) =>
      fields.find((f: any) => f.key === key)?.value ?? null;
    const maxSpendRaw = get(CUSTOMER_TIER_FIELDS.MAX_SPEND);
    const rawStatus = get(CUSTOMER_TIER_FIELDS.STATUS);
    return {
      id: edge.node.id,
      tier_id: get(COMMON_FIELDS.TIER_ID),
      tier_name: get(CUSTOMER_TIER_FIELDS.TIER_NAME),
      min_spend: parseFloat(get(CUSTOMER_TIER_FIELDS.MIN_SPEND) ?? "0"),
      max_spend: maxSpendRaw ? parseFloat(maxSpendRaw) : null,
      status: Object.values(STATUS).includes(rawStatus as STATUS)
        ? (rawStatus as STATUS)
        : null,
    };
  });
}

/**
 * Calculates the cutoff datetime based on the order duration.
 * @param now - The current date.
 * @param orderDuration - The order duration enum.
 * @returns The cutoff date, or null for all time.
 */
function calculateCutoffDatetime(
  now: Date,
  orderDuration: ORDER_DURATION,
): Date | null {
  const base = new Date(now);
  switch (orderDuration) {
    case ORDER_DURATION.LAST_30_DAYS:
      base.setDate(base.getDate() - 30);
      return base;
    case ORDER_DURATION.LAST_60_DAYS:
      base.setDate(base.getDate() - 60);
      return base;
    case ORDER_DURATION.LAST_90_DAYS:
      base.setDate(base.getDate() - 90);
      return base;
    case ORDER_DURATION.LAST_6_MONTHS:
      base.setMonth(base.getMonth() - 6);
      return base;
    case ORDER_DURATION.LAST_12_MONTHS:
      base.setFullYear(base.getFullYear() - 1);
      return base;
    case ORDER_DURATION.ALL_TIME:
      return null;
    default:
      base.setDate(base.getDate() - 30);
      return base;
  }
}

/**
 * Fetches and parses customer order history entries within the specified time window.
 * @param admin - The Shopify admin API client.
 * @param plainCustomerId - The plain customer ID.
 * @param customerGid - The full customer GID.
 * @param cutoffDatetime - The cutoff date for orders (null for all time).
 * @param windowEndMs - The end of the time window in milliseconds.
 * @returns An array of parsed OrderHistoryEntry objects.
 */
async function fetchCustomerOrderEntries(
  admin: any,
  plainCustomerId: string,
  customerGid: string,
  cutoffDatetime: Date | null,
  windowEndMs: number,
): Promise<OrderHistoryEntry[]> {
  const queries = [
    //`fields.${ORDER_HISTORY_LOG_FIELDS.CUSTOMER_ID}:"${customerGid}"`,
    `handle:${plainCustomerId}*`,
    `handle:${plainCustomerId}_*`,
    `display_name:${plainCustomerId}*`,
  ];

  let edges = await fetchOrderHistoryByQueries(admin, queries);
  if (edges.length === 0) {
    edges = await fetchOrderHistoryByScan(admin, plainCustomerId, customerGid);
  }

  const entries: OrderHistoryEntry[] = [];
  for (const edge of edges) {
    const { handle, fields } = edge.node;
    const datetime = orderEntryDatetime(fields);
    if (!datetime) continue;
    const ms = datetime.getTime();
    if (cutoffDatetime != null && ms < cutoffDatetime.getTime()) continue;
    if (ms > windowEndMs) continue;

    const subRaw = metaobjectFieldRaw(
      fields,
      ORDER_HISTORY_LOG_FIELDS.SUBTOTAL_AMOUNT,
    );
    const taxRaw = metaobjectFieldRaw(
      fields,
      ORDER_HISTORY_LOG_FIELDS.TAX_AMOUNT,
    );
    const shipRaw = metaobjectFieldRaw(
      fields,
      ORDER_HISTORY_LOG_FIELDS.SHIPPING_AMOUNT,
    );
    const refSubRaw = metaobjectFieldRaw(
      fields,
      ORDER_HISTORY_LOG_FIELDS.REFUNDED_SUBTOTAL_AMOUNT,
    );
    const refTaxRaw = metaobjectFieldRaw(
      fields,
      ORDER_HISTORY_LOG_FIELDS.REFUNDED_TAX_AMOUNT,
    );
    const refShipRaw = metaobjectFieldRaw(
      fields,
      ORDER_HISTORY_LOG_FIELDS.REFUNDED_SHIPPING_AMOUNT,
    );

    entries.push({
      handle,
      datetime,
      subtotalAmount: parseFloat(subRaw || "0"),
      taxAmount: parseFloat(taxRaw || "0"),
      shippingAmount: parseFloat(shipRaw || "0"),
      refundedSubtotalAmount: parseFloat(refSubRaw || "0"),
      refundedTaxAmount: parseFloat(refTaxRaw || "0"),
      refundedShippingAmount: parseFloat(refShipRaw || "0"),
    });
  }
  return entries;
}

/**
 * Calculates the customer's tier based on aggregated spend, tiers, and settings.
 * @param orders - Array of order history entries.
 * @param tiers - Array of tier entries.
 * @param settings - Global settings for calculation.
 * @param currentTierId - The current tier ID of the customer.
 * @returns An object containing aggregated spend, matched tier, and effective tier.
 */
function calculateTier(
  orders: OrderHistoryEntry[],
  tiers: TierEntry[],
  settings: GlobalSettings,
  currentTierId: string | null,
): {
  aggregatedSpend: number;
  matchedTier: TierEntry | null;
  effectiveTier: TierEntry | null;
} {
  let aggregatedSpend = 0;

  for (const entry of orders) {
    if (settings.allow_downgrade) {
      const netSubtotal = entry.subtotalAmount - entry.refundedSubtotalAmount;
      const netTax = entry.taxAmount - entry.refundedTaxAmount;
      const netShipping = entry.shippingAmount - entry.refundedShippingAmount;
      aggregatedSpend += netSubtotal;
      if (settings.include_taxes) aggregatedSpend += netTax;
      if (settings.include_shipping) aggregatedSpend += netShipping;
    } else {
      aggregatedSpend += entry.subtotalAmount;
      if (settings.include_taxes) aggregatedSpend += entry.taxAmount;
      if (settings.include_shipping) aggregatedSpend += entry.shippingAmount;
    }
  }

  aggregatedSpend = Math.max(0, aggregatedSpend);

  const activeTiers = tiers.filter((t) => t.status === STATUS.ACTIVE);
  const matchedTier =
    activeTiers.find((tier) => {
      const aboveMin = aggregatedSpend >= tier.min_spend;
      const belowMax =
        tier.max_spend === null ? true : aggregatedSpend <= tier.max_spend;
      return aboveMin && belowMax;
    }) ?? null;
  console.log("meatched tier", { aggregatedSpend, matchedTier });
  if (!matchedTier)
    return { aggregatedSpend, matchedTier: null, effectiveTier: null };

  const sorted = [...activeTiers].sort((a, b) => a.min_spend - b.min_spend);
  const currentRank = sorted.findIndex((t) => t.tier_id === currentTierId);
  const matchedRank = sorted.findIndex(
    (t) => t.tier_id === matchedTier.tier_id,
  );

  let effectiveTier = matchedTier;
  if (
    !settings.allow_downgrade &&
    currentRank !== -1 &&
    matchedRank < currentRank
  ) {
    effectiveTier =
      tiers.find((t) => t.tier_id === currentTierId) ?? matchedTier;
  }

  return { aggregatedSpend, matchedTier, effectiveTier };
}

/**
 * Updates the active customer count for a tier by incrementing or decrementing.
 * @param admin - The Shopify admin API client.
 * @param entry - The tier metaobject edge.
 * @param increment - The amount to increment (positive) or decrement (negative).
 * @returns An object indicating success or failure with errors.
 */
async function updateTierCount(
  admin: any,
  entry: any,
  increment: number,
): Promise<{ ok: true } | { ok: false; errors: unknown[] }> {
  if (!entry) return { ok: true };
  const fields = entry.node.fields;
  const getField = (key: string) =>
    fields.find((f: any) => f.key === key)?.value ?? "0";
  const currentCount = parseInt(
    getField(CUSTOMER_TIER_FIELDS.ACTIVE_CUSTOMER_TIER_COUNT) || "0",
    10,
  );
  const updatedCount = Math.max(0, currentCount + increment);
  const res: any = await admin.graphql(
    `mutation UpdateTierCount($id: ID!, $fields: [MetaobjectFieldInput!]!) {
      metaobjectUpdate(id: $id, metaobject: { fields: $fields }) {
        metaobject { id }
        userErrors { field message }
      }
    }`,
    {
      variables: {
        id: entry.node.id,
        fields: [
          {
            key: CUSTOMER_TIER_FIELDS.ACTIVE_CUSTOMER_TIER_COUNT,
            value: String(updatedCount),
          },
        ],
      },
    },
  );
  const body: any = await res.json();
  const errors = body.data?.metaobjectUpdate?.userErrors ?? [];
  return errors.length ? { ok: false, errors } : { ok: true };
}

/**
 * Given only `admin` and `customerId`, runs the full tier assignment pipeline:
 * fetches configs, order history, calculates effective tier, updates counts.
 *
 * @returns { customerId, currentTier, updatedTier, aggregatedSpend }
 *
 * @example
 */
export async function assignCustomerTier({
  admin,
  customerId,
  signal,
}: {
  admin: any;
  customerId: string;
  signal?: AbortSignal;
}): Promise<AssignCustomerTierResult> {
  const plainCustomerId = customerId.replace(
    /^gid:\/\/shopify\/Customer\//,
    "",
  );
  const customerGid = customerId.startsWith("gid://")
    ? customerId
    : `gid://shopify/Customer/${customerId}`;
  try {
    const [tierEdges, appConfigEdges] = await Promise.all([
      fetchAllEdgesForType(admin, TIER_CONFIG_TYPE),
      fetchAllEdgesForType(admin, APP_CONFIG_TYPE),
    ]);
    const appConfigMap = parseAppConfigMap(appConfigEdges);
    const globalSettings = parseGlobalSettings(appConfigMap);
    const orderDuration = parseOrderDuration(appConfigMap);
    const tierEntries = parseTierEntries(tierEdges);

    const cutoffDatetime = calculateCutoffDatetime(new Date(), orderDuration);
    const windowEndMs = Date.now();
    const [orderEntries, currentTierId] = await Promise.all([
      fetchCustomerOrderEntries(
        admin,
        plainCustomerId,
        customerGid,
        cutoffDatetime,
        windowEndMs,
      ),
      (async (): Promise<string | null> => {
        const res: any = await admin.graphql(
          `query GetCustomerTier($id: ID!) {
          customer(id: $id) {
            tier: metafield(namespace: "${CUSTOMER_METAFIELD.NAMESPACE}", key: "${CUSTOMER_METAFIELD.KEY}") {
              value
            }
          }
        }`,
          { variables: { id: customerGid }, signal },
        );
        const body: any = await res.json();
        const val =
          body.data?.customer?.tier?.value ??
          body.data?.customer?.tierLegacy?.value;
        return typeof val === "string" && val.trim() ? val.trim() : null;
      })(),
    ]);

    const { aggregatedSpend, matchedTier, effectiveTier } = calculateTier(
      orderEntries,
      tierEntries,
      globalSettings,
      currentTierId,
    );
    if (!matchedTier || !effectiveTier) {
      return {
        customerId,
        currentTier: currentTierId,
        updatedTier: "none",
        aggregatedSpend,
      };
    }

    if (currentTierId !== effectiveTier.tier_id) {
      const findEdge = (tierId: string | null) =>
        tierEdges.find((edge: any) =>
          edge.node.fields.find(
            (f: any) => f.key === COMMON_FIELDS.TIER_ID && f.value === tierId,
          ),
        );

      const oldEdge = findEdge(currentTierId);
      const newEdge = findEdge(effectiveTier.tier_id);

      if (currentTierId && oldEdge) {
        const result = await updateTierCount(admin, oldEdge, -1);
        if (!result.ok)
          throw new Error(
            `Failed to decrement tier count: ${JSON.stringify(result.errors)}`,
          );
      }

      const result = await updateTierCount(admin, newEdge, +1);
      if (!result.ok)
        throw new Error(
          `Failed to increment tier count: ${JSON.stringify(result.errors)}`,
        );
    }

    return {
      customerId,
      currentTier: currentTierId,
      updatedTier: effectiveTier.tier_id ?? "none",
      aggregatedSpend,
    };
  } catch (err) {
    return {
      customerId,
      currentTier: null,
      updatedTier: "none",
      aggregatedSpend: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
