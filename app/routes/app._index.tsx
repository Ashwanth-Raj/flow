// //flow-of-order/app/routes/app._index.tsx

import { useEffect, useRef, useState } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import {
  ensureCustomerTierDefinition,
  ensureOrderHistoryLogDefinition,
  ensureCustomerTierAndDiscountConfigDefinition,
  ensureAppConfigDefinition,
  ensureCustomerTierMetaobjectDefinition,
  ensureSyncStatusDefinition,
} from "../utils/ensureDefinitions.server";
import { runSync } from "./api.flow.update-tier";

type Tier = {
  tier_name: string;
  minimum_spend: string;
  maximum_spend: string;
  status: "Active" | "Inactive";
  alternate_tier_id?: string;
  active_tier_count?: string;
};

type TierError = {
  tier_name?: string;
  minimum_spend?: string;
  maximum_spend?: string;
};

const emptyTier = (): Tier => ({
  tier_name: "",
  minimum_spend: "",
  maximum_spend: "",
  status: "Active",
  alternate_tier_id: "",
  active_tier_count: "0",
});

const UPSERT_MUTATION = `#graphql
  mutation Upsert($handle: MetaobjectHandleInput!, $metaobject: MetaobjectUpsertInput!) {
    metaobjectUpsert(handle: $handle, metaobject: $metaobject) {
      metaobject { id }
      userErrors { field message }
    }
  }`;

export const loader = async ({ request }: LoaderFunctionArgs) => {
  //const { admin } = await authenticate.admin(request);
  const { admin, session } = await authenticate.admin(request);
    try {
    await Promise.all([
     // ensureCustomerTierDefinition(admin),
      ensureOrderHistoryLogDefinition(admin),
      ensureCustomerTierAndDiscountConfigDefinition(admin),
      ensureAppConfigDefinition(admin),
       ensureCustomerTierMetaobjectDefinition(admin),
      ensureSyncStatusDefinition(admin)
    ]);
  } catch (error) {
    console.error("Definition setup error:", error);
  }

 // await runCustomerTierRebuild(admin, session.shop);
 const shop = session.shop;

  runSync(admin, shop).catch((err) => {
    console.error("Test runSync failed:", err);
  });

  return {
  tiers: [],
  orderDuration: "last_30_days",
};

  // try {
  //   await Promise.all([
  //     ensureCustomerTierDefinition(admin),
  //     ensureOrderHistoryLogDefinition(admin),
  //     ensureCustomerTierAndDiscountConfigDefinition(admin),
  //     ensureAppConfigDefinition(admin),
  //      ensureCustomerTierMetaobjectDefinition(admin),
  //     ensureSyncStatusDefinition(admin)
  //   ]);
  // } catch (error) {
  //   console.error("Definition setup error:", error);
  // }

  // const [tiersRes, durationRes] = await Promise.all([
  //   admin.graphql(`#graphql
  //     query {
  //       metaobjects(type: "customer_tier_and_discount_config", first: 50) {
  //         nodes {
  //           tier_name:         field(key: "tier_name")         { value }
  //           minimum_spend:     field(key: "minimum_spend")     { value }
  //           maximum_spend:     field(key: "maximum_spend")     { value }
  //           status:            field(key: "status")            { value }
  //           alternate_tier_id: field(key: "alternate_tier_id") { value }
  //           active_tier_count: field(key: "active_tier_count") { value }
  //         }
  //       }
  //     }`),
  //   admin.graphql(`#graphql
  //     query {
  //       metaobjects(type: "app_config", first: 1, query: "handle:order_duration") {
  //         nodes { value: field(key: "value") { value } }
  //       }
  //     }`),
  // ]);

  // const [tiersJson, durationJson] = await Promise.all([
  //   tiersRes.json(),
  //   durationRes.json(),
  // ]);

  // const tiers: Tier[] = (tiersJson.data?.metaobjects?.nodes ?? [])
  //   .map((node: any) => ({
  //     tier_name: node.tier_name?.value ?? "",
  //     minimum_spend: node.minimum_spend?.value ?? "",
  //     maximum_spend: node.maximum_spend?.value ?? "",
  //     status: node.status?.value ?? "Active",
  //     alternate_tier_id: node.alternate_tier_id?.value ?? "",
  //     active_tier_count: node.active_tier_count?.value ?? "0",
  //   }))
  //   .sort(
  //     (a: Tier, b: Tier) => Number(a.minimum_spend) - Number(b.minimum_spend),
  //   );

  // const durationRaw = durationJson.data?.metaobjects?.nodes?.[0]?.value?.value;
  // const orderDuration = durationRaw
  //   ? JSON.parse(durationRaw).order_duration
  //   : "last_30_days";

  // return { tiers, orderDuration };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const tiers = JSON.parse(formData.get("tiers") as string) as Tier[];
  const orderDuration = formData.get("orderDuration") as string;

  const tierUpserts = tiers.map((tier, index) => {
    const tierId = `csd_tier_${index + 1}`;
    return admin.graphql(UPSERT_MUTATION, {
      variables: {
        handle: { type: "customer_tier_and_discount_config", handle: tierId },
        metaobject: {
          fields: [
            { key: "tier_id", value: tierId },
            { key: "tier_name", value: tier.tier_name },
            { key: "minimum_spend", value: tier.minimum_spend },
            { key: "maximum_spend", value: tier.maximum_spend ?? "" },
            { key: "status", value: tier.status },
            { key: "alternate_tier_id", value: tier.alternate_tier_id ?? "" },
            { key: "active_tier_count", value: tier.active_tier_count ?? "0" },
          ],
        },
      },
    });
  });

  const durationUpsert = admin.graphql(UPSERT_MUTATION, {
    variables: {
      handle: { type: "app_config", handle: "order_duration" },
      metaobject: {
        fields: [
          { key: "key", value: "order_duration" },
          {
            key: "value",
            value: JSON.stringify({ order_duration: orderDuration }),
          },
        ],
      },
    },
  });

  await Promise.all([...tierUpserts, durationUpsert]);
  return { success: true };
};

export default function Index() {
  const { tiers: loadedTiers, orderDuration: loadedDuration } =
    useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();

  const [tiers, setTiers] = useState<Tier[]>(
    loadedTiers.length ? loadedTiers : [emptyTier()],
  );
  const [orderDuration, setOrderDuration] = useState(loadedDuration);
  const [errors, setErrors] = useState<TierError[]>([]);

  const [pendingInactiveIndex, setPendingInactiveIndex] = useState<
    number | null
  >(null);
  const [selectedAlternateTierId, setSelectedAlternateTierId] =
    useState<string>("");

  const [selectResetKeys, setSelectResetKeys] = useState<number[]>(() =>
    Array(loadedTiers.length || 1).fill(0),
  );

  // Ref to the s-modal element to call showOverlay() / hideOverlay() directly
  const modalRef = useRef<any>(null);

  const isLoading = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.data?.success) shopify.toast.show("Tiers saved successfully");
  }, [fetcher.data]);

  useEffect(() => {
    if (loadedTiers.length) {
      setTiers(loadedTiers);
      setErrors([]);
      setSelectResetKeys(Array(loadedTiers.length).fill(0));
    }
  }, [loadedTiers]);

  const validateTiers = (updatedTiers: Tier[]): TierError[] => {
    return updatedTiers.map((tier, i) => {
      const err: TierError = {};
      const min = Number(tier.minimum_spend);
      const max = tier.maximum_spend ? Number(tier.maximum_spend) : null;

      if (!tier.tier_name.trim()) {
        err.tier_name = "Tier name is required";
      } else {
        const isDuplicate = updatedTiers.some(
          (otherTier, otherIndex) =>
            otherIndex !== i &&
            otherTier.tier_name.trim() === tier.tier_name.trim(),
        );
        if (isDuplicate) err.tier_name = "Tier name must be unique";
      }

      if (tier.minimum_spend === "" || isNaN(min)) {
        err.minimum_spend = "Minimum spend is required";
      } else if (min < 0) {
        err.minimum_spend = "Minimum spend must be 0 or greater";
      }

      if (max !== null) {
        if (isNaN(max)) {
          err.maximum_spend = "Maximum spend must be a valid number";
        } else if (max <= min) {
          err.maximum_spend =
            "Maximum spend must be greater than minimum spend";
        }
      }

      if (!err.minimum_spend && !err.maximum_spend) {
        updatedTiers.forEach((otherTier, otherIndex) => {
          if (otherIndex === i) return;
          const otherMin = Number(otherTier.minimum_spend);
          const otherMax = otherTier.maximum_spend
            ? Number(otherTier.maximum_spend)
            : Infinity;
          const currentMax = max !== null ? max : Infinity;
          if (min <= otherMax && currentMax > otherMin) {
            err.minimum_spend = `Tier range overlaps with "${otherTier.tier_name || `Tier ${otherIndex + 1}`}"`;
          }
        });
      }

      return err;
    });
  };

  const updateTier = (index: number, field: keyof Tier, value: string) => {
    const updatedTiers = tiers.map((t, i) =>
      i === index ? { ...t, [field]: value } : t,
    );
    setTiers(updatedTiers);
    setErrors(validateTiers(updatedTiers));
  };

  const handleStatusChange = (index: number, value: string) => {
    if (value === "Inactive") {
      const otherActiveTiers = tiers.filter(
        (t, i) => i !== index && t.status === "Active",
      );
      if (otherActiveTiers.length === 0) {
        shopify.toast.show("At least one tier must remain Active");
        // Force the select back to Active visually
        setSelectResetKeys((prev) => {
          const next = [...prev];
          next[index] = (next[index] ?? 0) + 1;
          return next;
        });
        return;
      }
      setSelectedAlternateTierId(
        `csd_tier_${tiers.indexOf(otherActiveTiers[0]) + 1}`,
      );
      setPendingInactiveIndex(index);
      modalRef.current?.showOverlay();
    } else {
      updateTier(index, "status", value);
    }
  };

  const handleModalConfirm = () => {
    if (pendingInactiveIndex === null) return;

    const pendingTier = tiers[pendingInactiveIndex];
    const customersToMove = Number(pendingTier.active_tier_count ?? 0);

    // Update tiers: set pending tier inactive with 0 count,
    // add customers to the selected alternate tier
    const updated = tiers.map((t, i) => {
      if (i === pendingInactiveIndex) {
        // Set this tier to inactive
        return {
          ...t,
          status: "Inactive" as const,
          alternate_tier_id: selectedAlternateTierId,
          active_tier_count: "0",
        };
      } else if (
        `csd_tier_${tiers.indexOf(t) + 1}` === selectedAlternateTierId
      ) {
        // Add customers to the alternate tier
        const currentCount = Number(t.active_tier_count ?? 0);
        return {
          ...t,
          active_tier_count: String(currentCount + customersToMove),
        };
      }
      return t;
    });

    setTiers(updated);
    setErrors(validateTiers(updated));
    setPendingInactiveIndex(null);
  };

  const handleModalCancel = () => {
    // Force the select back to Active for the pending tier
    if (pendingInactiveIndex !== null) {
      setSelectResetKeys((prev) => {
        const next = [...prev];
        next[pendingInactiveIndex] = (next[pendingInactiveIndex] ?? 0) + 1;
        return next;
      });
    }
    setPendingInactiveIndex(null);
  };

  const handleSave = () => {
    const newErrors = validateTiers(tiers);
    setErrors(newErrors);
    if (
      newErrors.some((e) => e.tier_name || e.minimum_spend || e.maximum_spend)
    )
      return;

    const sorted = [...tiers].sort(
      (a, b) => Number(a.minimum_spend) - Number(b.minimum_spend),
    );
    setTiers(sorted);
    fetcher.submit(
      { tiers: JSON.stringify(sorted), orderDuration },
      { method: "POST" },
    );
  };

  const handleAddTier = () => {
    if (tiers.length >= 10) {
      shopify.toast.show("Maximum 10 tiers allowed");
      return;
    }
    setTiers((prev) => [...prev, emptyTier()]);
    setErrors((prev) => [...prev, {}]);
    setSelectResetKeys((prev) => [...prev, 0]); // add key for new tier
  };

  const openFlow = () => {
    const shop = new URLSearchParams(window.location.search).get("shop");
    if (shop) window.open(`https://${shop}/admin/apps/flow`, "_blank");
  };

  // Derived from state — recalculated on every render, always fresh
  const pendingTier =
    pendingInactiveIndex !== null ? tiers[pendingInactiveIndex] : null;
  const otherActiveTiers =
    pendingInactiveIndex !== null
      ? tiers.filter(
          (t, i) => i !== pendingInactiveIndex && t.status === "Active",
        )
      : [];

  return (
    <s-page heading="Customer Tier Settings">
      <s-section>
        <s-box padding-block-end="base" padding="small">
          <s-button onClick={openFlow}>Install / Open Shopify Flow</s-button>
        </s-box>

        <s-box border="base" padding="base" border-radius="small">
          <s-stack gap="small-100">
            <s-stack gap="small-100">
              <h3>Customer Tiers</h3>
              <s-text>
                Define spend thresholds for automatic tier assignment. Rows sort
                by minimum spend on save.
              </s-text>
            </s-stack>

            {/* Table Header */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "2fr 2fr 2fr 1.5fr",
                gap: "8px",
              }}
            >
              <s-heading font-weight="semibold">Tier Name</s-heading>
              <s-heading font-weight="semibold">Minimum Spend</s-heading>
              <s-heading font-weight="semibold">
                Maximum Spend (Optional)
              </s-heading>
              <s-heading font-weight="semibold">Status</s-heading>
            </div>

            {/* Tier Rows */}
            {tiers.map((tier, index) => (
              <div
                key={index}
                style={{
                  display: "grid",
                  gridTemplateColumns: "2fr 2fr 2fr 1.5fr",
                  gap: "8px",
                  alignItems: "start",
                }}
              >
                <s-text-field
                  value={tier.tier_name}
                  placeholder="Tier name"
                  error={errors[index]?.tier_name}
                  onChange={(e: any) =>
                    updateTier(index, "tier_name", e.currentTarget.value)
                  }
                />
                <s-number-field
                  value={tier.minimum_spend}
                  step={0.01}
                  min={0}
                  placeholder="0.00"
                  error={errors[index]?.minimum_spend}
                  onChange={(e: any) =>
                    updateTier(index, "minimum_spend", e.currentTarget.value)
                  }
                />
                <s-number-field
                  value={tier.maximum_spend}
                  step={0.01}
                  placeholder="0.00"
                  error={errors[index]?.maximum_spend}
                  onChange={(e: any) =>
                    updateTier(index, "maximum_spend", e.currentTarget.value)
                  }
                />
                {/* Plain s-select with key to force reset */}
                <s-select
                  key={selectResetKeys[index] ?? 0}
                  value={tier.status}
                  onChange={(e: any) =>
                    handleStatusChange(index, e.currentTarget.value)
                  }
                >
                  <s-option value="Active">Active</s-option>
                  <s-option value="Inactive">Inactive</s-option>
                </s-select>
              </div>
            ))}

            {/*
              Single shared modal for inactive confirmation.
              Opened programmatically via modalRef.current.showOverlay().
              No trigger button needed in JSX — the select onChange handles it.
            */}
            <s-modal
              ref={modalRef}
              id="inactive-tier-modal"
              heading="Set Tier Inactive?"
              accessibilityLabel="Confirm setting tier inactive and choose an alternate tier"
              onHide={handleModalCancel}
            >
              <s-stack gap="base">
                {pendingTier ? (
                  <>
                    <s-text>
                      Are you sure you want to set &quot;{pendingTier.tier_name}
                      &quot; to inactive?
                    </s-text>
                    <s-text>
                      Choose an alternate tier for{" "}
                      {pendingTier.active_tier_count ?? "0"} active customer
                      currently on this tier:
                    </s-text>
                    {/*
                      s-choice-list in single-select mode (no `multiple` prop).
                      Use `selected` on individual s-choice to control selection
                      instead of the `values` array prop, which doesn't work
                      reliably as a JSX attribute on web components.
                    */}
                    <s-choice-list
                      label="Alternate tier"
                      name="alternate_tier"
                      onChange={(e: any) => {
                        const selected = e.currentTarget.values;
                        if (selected && selected.length > 0) {
                          setSelectedAlternateTierId(selected[0]);
                        }
                      }}
                    >
                      {otherActiveTiers.map((t) => {
                        const tierId = `csd_tier_${tiers.indexOf(t) + 1}`;
                        return (
                          <s-choice
                            key={tierId}
                            value={tierId}
                            selected={selectedAlternateTierId === tierId}
                          >
                            {t.tier_name}
                          </s-choice>
                        );
                      })}
                    </s-choice-list>
                  </>
                ) : null}
              </s-stack>

              <s-button
                slot="primary-action"
                variant="primary"
                tone="critical"
                {...({
                  commandFor: "inactive-tier-modal",
                  command: "--hide",
                } as any)}
                onClick={handleModalConfirm}
              >
                Confirm
              </s-button>
              <s-button
                slot="secondary-actions"
                variant="secondary"
                {...({
                  commandFor: "inactive-tier-modal",
                  command: "--hide",
                } as any)}
                onClick={handleModalCancel}
              >
                Cancel
              </s-button>
            </s-modal>

            {/* Order Duration */}
            <s-box border="base" padding="base" border-radius="small">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "16px",
                }}
              >
                <s-stack gap="small-300">
                  <s-text font-weight="semibold">Order Duration</s-text>
                  <s-text>
                    Time period used to calculate a customer&apos;s total spend
                    for tier assignment.
                  </s-text>
                </s-stack>
                <s-select
                  value={orderDuration}
                  onChange={(e: any) => setOrderDuration(e.currentTarget.value)}
                >
                  <s-option value="last_30_days">Last 30 Days</s-option>
                  <s-option value="last_60_days">Last 60 Days</s-option>
                  <s-option value="last_90_days">Last 90 Days</s-option>
                </s-select>
              </div>
            </s-box>

            {/* Actions */}
            <s-stack direction="inline" gap="small">
              <s-button
                variant="primary"
                onClick={handleSave}
                loading={isLoading}
              >
                Save
              </s-button>
              <s-button onClick={handleAddTier} disabled={tiers.length >= 10}>
                + Add Tier ({tiers.length} / 10)
              </s-button>
            </s-stack>
          </s-stack>
        </s-box>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) =>
  boundary.headers(headersArgs);
