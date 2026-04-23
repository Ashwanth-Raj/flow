export enum SYNC_METAOBJECT_TYPE {
  CUSTOMER_TIER_PROCESSING = "customer_tier_processing",
  TIER_SYNC_STATUS = "tier_sync_status",
}

export enum SYNC_STATUS_VALUE {
  IN_PROGRESS = "In Progress",
  COMPLETED = "Completed",
  COMPLETE = "Complete",
}

export enum SYNC_STAGE {
  FETCH_CUST = "FETCH_CUST",
  METAOBJECT_ENTRY = "METAOBJECT_ENTRY",
}

export enum TIER_STATUS {
  OPEN = "open",
  IN_PROGRESS = "in_progress",
  COMPLETED = "completed",
  FAILED = "failed",
}

export enum ERROR_MODULE {
  CUSTOMER_SYNC = "CUSTOMER_SYNC",
  CUSTOMER_UPDATE = "CUSTOMER_UPDATE",
}