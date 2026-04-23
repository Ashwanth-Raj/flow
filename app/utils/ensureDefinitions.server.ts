//flow-of-order/app/utils/ensureDefinitions.server.ts
export async function ensureCustomerTierDefinition(admin: any) {
  const checkResponse = await admin.graphql(`
    #graphql
    query {
      metafieldDefinitions(
        first: 1
        ownerType: CUSTOMER
        namespace: "custom"
        key: "tier"
      ) {
        nodes {
          id
        }
      }
    }
  `);

  const checkJson = await checkResponse.json();
  const exists = checkJson?.data?.metafieldDefinitions?.nodes?.length > 0;

  if (!exists) {
    await admin.graphql(`
      #graphql
      mutation {
        metafieldDefinitionCreate(
          definition: {
            name: "Customer Tier"
            namespace: "custom"
            key: "tier"
            type: "single_line_text_field"
            ownerType: CUSTOMER
            description: "Assigned tier based on order subtotal threshold"
          }
        ) {
          createdDefinition { id }
          userErrors {
            code
            message
          }
        }
      }
    `);
    console.log(`Customer Metafield definition Created`);
  } else {
    console.log(`customer Metafield definition already Exists`);
  }
}

export async function ensureOrderHistoryLogDefinition(admin: any) {
  const checkRes = await admin.graphql(`
    #graphql
    query {
      metaobjectDefinitionByType(type: "order_history_log") {
        id
      }
    }
  `);

  const checkJson = await checkRes.json();
  const exists = Boolean(checkJson?.data?.metaobjectDefinitionByType);

  if (exists) {
    console.log("order_history_log already exists, skipping");
    return;
  }

  const createRes = await admin.graphql(
    `
    #graphql
    mutation CreateMetaobjectDefinition($definition: MetaobjectDefinitionCreateInput!) {
      metaobjectDefinitionCreate(definition: $definition) {
        metaobjectDefinition { id type }
        userErrors { field message code }
      }
    }
  `,
    {
      variables: {
        definition: {
          name: "Order History Log",
          type: "order_history_log",
          fieldDefinitions: [
            {
              name: "Name",
              key: "name",
              type: "single_line_text_field",
            },
            {
              name: "Customer Id",
              key: "customer_id",
              type: "customer_reference",
            },
            {
              name: "Customer Tier",
              key: "customer_tier",
              type: "single_line_text_field",
            },
            { name: "Month", key: "month", type: "date_time" },
            {
              name: "Tax Amount",
              key: "tax_amount",
              type: "number_decimal",
            },
            {
              name: "Shipping Amount",
              key: "shipping_amount",
              type: "number_decimal",
            },
            {
              name: "Subtotal Amount",
              key: "subtotal_amount",
              type: "number_decimal",
            },
            {
              name: "Order Object",
              key: "order_object",
              type: "json",
            },
          ],
        },
      },
    },
  );

  const createJson = await createRes.json();
  const userErrors =
    createJson?.data?.metaobjectDefinitionCreate?.userErrors ?? [];

  if (userErrors.length > 0) {
    console.error("Error creating customer_tier_config:", userErrors);
    return;
  }

  console.log("Order History Log created successfully");
}

export async function ensureCustomerTierAndDiscountConfigDefinition(
  admin: any,
) {
  const checkRes = await admin.graphql(`
    #graphql
    query {
      metaobjectDefinitionByType(type: "customer_tier_and_discount_config") {
        id
      }
    }
  `);

  const checkJson = await checkRes.json();
  const exists = !!checkJson?.data?.metaobjectDefinitionByType;

  if (exists) {
    console.log("customer_tier_and_discount_config already exists, skipping");
    return;
  }

  const createRes = await admin.graphql(
    `
    #graphql
    mutation CreateMetaobjectDefinition($definition: MetaobjectDefinitionCreateInput!) {
      metaobjectDefinitionCreate(definition: $definition) {
        metaobjectDefinition { id type }
        userErrors { field message code }
      }
    }
  `,
    {
      variables: {
        definition: {
          name: "Customer Tier and Discount Config",
          type: "customer_tier_and_discount_config",
          fieldDefinitions: [
            {
              name: "Tier Id",
              key: "tier_id",
              type: "single_line_text_field",
              required: true,
            },
            {
              name: "Tier Name",
              key: "tier_name",
              type: "single_line_text_field",
              required: true,
            },
            {
              name: "Minimum Spend",
              key: "minimum_spend",
              type: "number_decimal",
              required: true,
            },
            {
              name: "Maximum Spend",
              key: "maximum_spend",
              type: "number_decimal",
            },
            {
              name: "Status",
              key: "status",
              type: "single_line_text_field",
              required: true,
            },
            {
              name: "Alternate Tier Id",
              key: "alternate_tier_id",
              type: "single_line_text_field",
            },
            {
              name: "Active Tier Count",
              key: "active_tier_count",
              type: "number_integer",
            },
          ],
        },
      },
    },
  );

  const createJson = await createRes.json();
  const userErrors =
    createJson?.data?.metaobjectDefinitionCreate?.userErrors ?? [];

  if (userErrors.length > 0) {
    console.error(
      "Error creating customer_tier_and_discount_config:",
      userErrors,
    );
    return;
  }

  console.log("customer_tier_and_discount_config created successfully");
}

export async function ensureAppConfigDefinition(admin: any) {
  const checkRes = await admin.graphql(`
    #graphql
    query {
      metaobjectDefinitionByType(type: "app_config") {
        id
      }
    }
  `);

  const checkJson = await checkRes.json();
  const exists = !!checkJson?.data?.metaobjectDefinitionByType;

  if (exists) {
    console.log("app_config already exists, skipping");
    return;
  }

  const createRes = await admin.graphql(
    `
    #graphql
    mutation CreateMetaobjectDefinition($definition: MetaobjectDefinitionCreateInput!) {
      metaobjectDefinitionCreate(definition: $definition) {
        metaobjectDefinition { id type }
        userErrors { field message code }
      }
    }
  `,
    {
      variables: {
        definition: {
          name: "App Config",
          type: "app_config",
          fieldDefinitions: [
            {
              name: "Key",
              key: "key",
              type: "single_line_text_field",
              required: true,
            },
            { name: "Value", key: "value", type: "json", required: true },
          ],
        },
      },
    },
  );

  const createJson = await createRes.json();
  const userErrors =
    createJson?.data?.metaobjectDefinitionCreate?.userErrors ?? [];

  if (userErrors.length > 0) {
    console.error("Error creating app_config definition:", userErrors);
    return;
  }

  console.log("app_config created successfully");
}

export async function ensureCustomerTierMetaobjectDefinition(admin: any) {
  const checkRes = await admin.graphql(`
    #graphql
    query {
      metaobjectDefinitionByType(type: "customer_tier_processing") {
        id
      }
    }
  `);

  const checkJson = await checkRes.json();
  const exists = !!checkJson?.data?.metaobjectDefinitionByType;

  if (exists) {
    console.log("customer_tier metaobject already exists, skipping");
    return;
  }

  const createRes = await admin.graphql(
    `
    #graphql
    mutation CreateMetaobjectDefinition($definition: MetaobjectDefinitionCreateInput!) {
      metaobjectDefinitionCreate(definition: $definition) {
        metaobjectDefinition { id type }
        userErrors { field message code }
      }
    }
  `,
    {
      variables: {
        definition: {
          name: "Customer Tier Processing",
          type: "customer_tier_processing",
          displayNameKey: "cust_id",
          fieldDefinitions: [
            {
              name: "customer_id",
              key: "cust_id",
              type: "single_line_text_field",
            },
            {
              name: "current_tier",
              key: "current_tier",
              type: "single_line_text_field",
            },
            {
              name: "updated_tier",
              key: "updated_tier",
              type: "single_line_text_field",
            },
            {
              name: "status",
              key: "tier_status",
              type: "single_line_text_field",
            },
            {
              name: "retry_count",
              key: "retry_count",
              type: "number_integer",
            },
            {
              name: "created_at",
              key: "tier_created_at",
              type: "date_time",
            },
          ],
        },
      },
    },
  );

  const createJson = await createRes.json();
  const userErrors =
    createJson?.data?.metaobjectDefinitionCreate?.userErrors ?? [];

  if (userErrors.length > 0) {
    console.error("Error creating customer_tier definition:", userErrors);
    return;
  }

  console.log("customer_tier metaobject definition created successfully");
}

export async function ensureSyncStatusDefinition(admin: any) {
  const checkRes = await admin.graphql(`
    #graphql
    query {
      metaobjectDefinitionByType(type: "sync_status") {
        id
      }
    }
  `);

  const checkJson = await checkRes.json();
  const exists = !!checkJson?.data?.metaobjectDefinitionByType;

  if (exists) {
    console.log("sync_status already exists, skipping");
    return;
  }

  const createRes = await admin.graphql(
    `#graphql
    mutation CreateMetaobjectDefinition($definition: MetaobjectDefinitionCreateInput!) {
      metaobjectDefinitionCreate(definition: $definition) {
        metaobjectDefinition { id type }
        userErrors { field message code }
      }
    }
  `,
    {
      variables: {
        definition: {
          name: "Tier Sync Status",
          type: "tier_sync_status",
          displayNameKey: "sync_status_value",
          fieldDefinitions: [
            {
              name: "customer_count",
              key: "customer_count",
              type: "number_integer",
            },
            {
              name: "synced_count",
              key: "synced_count",
              type: "number_integer",
            },
            {
              name: "status",
              key: "sync_status_value",
              type: "single_line_text_field",
            },
            {
              name: "stage",
              key: "sync_stage",
              type: "single_line_text_field",
            },
            {
              name: "updated_at",
              key: "sync_updated_at",
              type: "date_time",
            },
          ],
        },
      },
    },
  );

  const createJson = await createRes.json();
  const userErrors =
    createJson?.data?.metaobjectDefinitionCreate?.userErrors ?? [];

  if (userErrors.length > 0) {
    console.error("Error creating sync_status definition:", userErrors);
    return;
  }

  console.log("sync_status definition created successfully");
}
