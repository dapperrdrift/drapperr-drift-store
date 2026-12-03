// Shared Meta (Facebook) Pixel / Conversions API configuration.
// Safe to import from both client and server code — contains no secrets.

export const META_PIXEL_ID =
  process.env.NEXT_PUBLIC_META_PIXEL_ID || '1844094080249164' // "Dapperrdrift001 Main"

export const META_DOMAIN_VERIFICATION = '5I58hk6fjus9m157r7xddvq0n74uhv'

export const META_CURRENCY = 'INR'

/** Standard events the browser is allowed to forward to the Conversions API via /api/meta/event. */
export const CLIENT_FORWARDABLE_EVENTS = [
  'PageView',
  'ViewContent',
  'AddToCart',
  'InitiateCheckout',
  'AddPaymentInfo',
  'Search',
  'Lead',
  'CompleteRegistration',
  'Contact',
] as const

export type ClientForwardableEvent = (typeof CLIENT_FORWARDABLE_EVENTS)[number]

export interface MetaContent {
  id: string
  quantity: number
  item_price?: number
}

export interface MetaCustomData {
  value?: number
  currency?: string
  content_ids?: string[]
  content_name?: string
  content_type?: 'product' | 'product_group'
  content_category?: string
  contents?: MetaContent[]
  num_items?: number
  order_id?: string
  search_string?: string
}

/** Deterministic event id for a Purchase so the browser Pixel and the server CAPI event deduplicate. */
export const purchaseEventId = (orderId: string) => `purchase_${orderId}`
