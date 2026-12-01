export const CART_LIMITS = {
  minItemQuantity: 1,
  maxItemQuantity: 20,
  maxDistinctItems: 20,
  maxTotalQuantity: 50,
} as const;

export const CHECKOUT_LIMITS = {
  customerName: 100,
  customerPhone: 20,
  customerEmail: 254,
  note: 500,
} as const;

export const ORDER_RATE_LIMIT_POLICIES = [
  { limit: 5, windowSeconds: 10 * 60 },
  { limit: 20, windowSeconds: 60 * 60 },
] as const;

export const ORDER_LIMITS = {
  orderNumberAttempts: 5,
  maximumTotalMinor: 2_147_483_647,
} as const;

export const PRODUCT_LIMITS = {
  name: 120,
  slug: 140,
  description: 1000,
  maximumPriceMinor: 2_147_483_647,
  minimumSortOrder: -1_000_000,
  maximumSortOrder: 1_000_000,
} as const;

export const PRODUCT_IMAGE_LIMITS = {
  maximumBytes: 10 * 1024 * 1024,
  maximumDimension: 6000,
  maximumPixels: 24_000_000,
  maximumConcurrentDecodes: 2,
  processingTimeoutSeconds: 10,
  outputDimension: 2000,
  quality: 82,
  stagingLifetimeMs: 24 * 60 * 60 * 1000,
  uploadTokenLifetimeMs: 15 * 60 * 1000,
  allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
} as const;

export const CATEGORY_LIMITS = {
  name: 80,
  slug: 100,
  description: 300,
  minimumSortOrder: -1_000_000,
  maximumSortOrder: 1_000_000,
} as const;
