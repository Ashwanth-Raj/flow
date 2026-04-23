export enum APP_CONFIG_FIELDS {
  KEY = "key",
  VALUE = "value",
}

export enum APP_CONFIG_KEY {
  ORDER_DURATION = "order_duration",
  PUBLICATION_ID = "publication_id",
}

export enum COMMON_FIELDS {
  TIER_ID = "tier_id",
  BEHAVIOUR = "behaviour",
  RESTRICTED_TIERS = "restricted_tiers",
}

export enum CUSTOMER_TIER_FIELDS {
  TIER_NAME = "tier_name",
  MIN_SPEND = "minimum_spend",
  MAX_SPEND = "maximum_spend",
  ACTIVE_CUSTOMER_TIER_COUNT = "active_customer_tier_count",
  DISCOUNT_TYPE = "discount_type",
  DISCOUNT_VALUE = "discount_value",
  DISCOUNT_STATUS = "discount_status",
  STATUS = "status",
}

export enum ORDER_HISTORY_LOG_FIELDS {
  CUSTOMER_ID = "customer_id",
  CUSTOMER_TIER = "customer_tier",
  ORDER_CREATED_AT = "order_createdat",
  TAX_AMOUNT = "tax_amount",
  SHIPPING_AMOUNT = "shipping_amount",
  SUBTOTAL_AMOUNT = "subtotal_amount",
  TOTAL_AMOUNT = "total_amount",
  ORDER_OBJECT = "order_object",
  ORDER_UPDATED_AT = "order_updatedAt",
  ORDER_STATUS = "order_status",
  ORDER_ID = "order_id",
  REFUNDED_TAX_AMOUNT = "refunded_tax_amount",
  REFUNDED_SHIPPING_AMOUNT = "refunded_shipping_amount",
  REFUNDED_SUBTOTAL_AMOUNT = "refunded_subtotal_amount",
}
