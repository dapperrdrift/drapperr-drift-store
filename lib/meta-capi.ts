import crypto from "crypto"

// Meta Conversions API (server-side events). Mirrors the browser pixel so ad
// tracking survives ad blockers / iOS privacy. Events share an `event_id` with
// the browser pixel so Meta de-duplicates them.

export const META_PIXEL_ID = "1058968160442019"
const GRAPH_VERSION = "v21.0"

export type MetaEventName = "PageView" | "ViewContent" | "AddToCart" | "InitiateCheckout" | "Purchase"

export interface MetaUserInfo {
  email?: string | null
  phone?: string | null
  firstName?: string | null
  lastName?: string | null
  city?: string | null
  state?: string | null
  zip?: string | null
  externalId?: string | null
  fbp?: string | null
  fbc?: string | null
  ip?: string | null
  userAgent?: string | null
}

export interface MetaEventInput {
  eventName: MetaEventName
  eventId: string
  eventSourceUrl?: string
  user?: MetaUserInfo
  customData?: Record<string, unknown>
}

const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest("hex")

function hashed(value: string | null | undefined, normalize: (v: string) => string = (v) => v.trim().toLowerCase()) {
  if (!value) return undefined
  const n = normalize(value)
  return n ? sha256(n) : undefined
}

// Meta wants digits only, with country code. Default to India (+91) for 10-digit numbers.
function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "")
  return digits.length === 10 ? `91${digits}` : digits
}

function buildUserData(u: MetaUserInfo = {}) {
  const alnum = (v: string) => v.trim().toLowerCase().replace(/[^a-z0-9]/g, "")
  const data: Record<string, unknown> = {
    em: hashed(u.email) && [hashed(u.email)],
    ph: u.phone ? [hashed(u.phone, normalizePhone)] : undefined,
    fn: hashed(u.firstName),
    ln: hashed(u.lastName),
    ct: hashed(u.city, alnum),
    st: hashed(u.state, alnum),
    zp: hashed(u.zip, alnum),
    country: hashed("in"),
    external_id: hashed(u.externalId, (v) => v),
    fbp: u.fbp || undefined,
    fbc: u.fbc || undefined,
    client_ip_address: u.ip || undefined,
    client_user_agent: u.userAgent || undefined,
  }
  for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k]
  return data
}

let warnedMissingToken = false

/** Fire-and-forget safe: never throws, so a Meta outage can't break checkout. */
export async function sendMetaEvent(input: MetaEventInput): Promise<void> {
  const token = process.env.META_CAPI_ACCESS_TOKEN
  if (!token) {
    if (!warnedMissingToken) {
      console.warn("[meta-capi] META_CAPI_ACCESS_TOKEN not set; server-side events are disabled")
      warnedMissingToken = true
    }
    return
  }

  const body: Record<string, unknown> = {
    data: [
      {
        event_name: input.eventName,
        event_time: Math.floor(Date.now() / 1000),
        event_id: input.eventId,
        action_source: "website",
        event_source_url: input.eventSourceUrl,
        user_data: buildUserData(input.user),
        custom_data: input.customData,
      },
    ],
  }
  const testCode = process.env.META_CAPI_TEST_EVENT_CODE
  if (testCode) body.test_event_code = testCode

  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${META_PIXEL_ID}/events?access_token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    if (!res.ok) {
      console.error("[meta-capi] Meta rejected event", input.eventName, res.status, await res.text())
    }
  } catch (err) {
    console.error("[meta-capi] request failed", input.eventName, err)
  }
}

interface PurchasePayload {
  user_id: string
  items: { variant_id: string; quantity: number; unit_price: number }[]
  shipping_address: Record<string, string>
  total_amount: number
}

/**
 * Purchase event from a verified, captured payment. event_id is the Razorpay order id,
 * matching the browser pixel's Purchase so Meta counts it once. `request` is optional
 * (absent in the Razorpay webhook, which has no browser cookies/IP).
 */
export async function sendMetaPurchase(
  payload: PurchasePayload,
  razorpayOrderId: string,
  request?: { cookies: { get(name: string): { value: string } | undefined }; headers: { get(name: string): string | null } },
): Promise<void> {
  const a = payload.shipping_address ?? {}
  await sendMetaEvent({
    eventName: "Purchase",
    eventId: razorpayOrderId,
    eventSourceUrl: "https://dapperrdrift.com/checkout",
    user: {
      email: a.email,
      phone: a.phone,
      firstName: a.firstName,
      lastName: a.lastName,
      city: a.city,
      state: a.state,
      zip: a.pincode,
      externalId: payload.user_id,
      fbp: request?.cookies.get("_fbp")?.value,
      fbc: request?.cookies.get("_fbc")?.value,
      ip: request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
      userAgent: request?.headers.get("user-agent"),
    },
    customData: {
      value: payload.total_amount,
      currency: "INR",
      content_type: "product",
      content_ids: payload.items.map((i) => i.variant_id),
      contents: payload.items.map((i) => ({ id: i.variant_id, quantity: i.quantity, item_price: i.unit_price })),
      num_items: payload.items.reduce((n, i) => n + i.quantity, 0),
    },
  })
}
