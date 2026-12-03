// Server-only: uses the secret META_CAPI_ACCESS_TOKEN. Never import from client components.
import crypto from 'crypto'
import { META_CURRENCY, META_PIXEL_ID, purchaseEventId, type MetaCustomData } from './config'

/**
 * Meta Conversions API (server-side events).
 *
 * Env:
 *   META_CAPI_ACCESS_TOKEN   (required) – system-user / dataset access token
 *   META_TEST_EVENT_CODE     (optional) – route events to "Test events" in Events Manager
 *   META_GRAPH_API_VERSION   (optional) – defaults to v24.0
 */

const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || 'v24.0'

export interface MetaUserInput {
  email?: string | null
  phone?: string | null
  firstName?: string | null
  lastName?: string | null
  city?: string | null
  state?: string | null
  zip?: string | null
  country?: string | null
  externalId?: string | null
  clientIp?: string | null
  userAgent?: string | null
  fbp?: string | null
  fbc?: string | null
}

export interface MetaServerEvent {
  eventName: string
  eventId: string
  eventSourceUrl?: string | null
  eventTime?: number
  actionSource?: 'website'
  user: MetaUserInput
  customData?: MetaCustomData
}

/** Browser identifiers captured at checkout so the server-side Purchase can still be matched to the visitor. */
// A type alias (not an interface) so it is assignable to Supabase's Json column type.
export type MetaBrowserContext = {
  fbp?: string | null
  fbc?: string | null
  client_ip?: string | null
  user_agent?: string | null
  event_source_url?: string | null
}

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex')

const hashNormalized = (value: string | null | undefined, normalize: (v: string) => string) => {
  if (!value) return undefined
  const n = normalize(value)
  return n ? sha256(n) : undefined
}

const lowerTrim = (v: string) => v.trim().toLowerCase()
const lettersOnly = (v: string) => v.toLowerCase().replace(/[^a-z]/g, '')

/** Indian numbers: strip non-digits, prefix country code 91 when given a bare 10-digit number. */
const normalizePhone = (v: string) => {
  let digits = v.replace(/\D/g, '').replace(/^0+/, '')
  if (digits.length === 10) digits = `91${digits}`
  return digits
}

/** Meta expects 2-letter state codes for US; for other countries the lowercase name stripped of spaces/punctuation. */
const normalizeState = lettersOnly

function buildUserData(u: MetaUserInput) {
  const userData: Record<string, unknown> = {
    em: hashNormalized(u.email, lowerTrim),
    ph: hashNormalized(u.phone, normalizePhone),
    fn: hashNormalized(u.firstName, lettersOnly),
    ln: hashNormalized(u.lastName, lettersOnly),
    ct: hashNormalized(u.city, lettersOnly),
    st: hashNormalized(u.state, normalizeState),
    zp: hashNormalized(u.zip, (v) => v.replace(/\s/g, '').toLowerCase()),
    country: hashNormalized(u.country ?? 'in', lettersOnly),
    external_id: hashNormalized(u.externalId, (v) => v.trim()),
    client_ip_address: u.clientIp || undefined,
    client_user_agent: u.userAgent || undefined,
    fbp: u.fbp || undefined,
    fbc: u.fbc || undefined,
  }
  // Meta accepts arrays for hashed fields; plain strings also work. Drop empty keys.
  return Object.fromEntries(Object.entries(userData).filter(([, v]) => v !== undefined))
}

/**
 * Sends one event to the Conversions API. Never throws — tracking must not break checkout.
 * Returns true when Meta accepted the event.
 */
export async function sendMetaEvent(event: MetaServerEvent): Promise<boolean> {
  const accessToken = process.env.META_CAPI_ACCESS_TOKEN
  if (!accessToken) {
    console.warn('[meta-capi] META_CAPI_ACCESS_TOKEN not set — skipping', event.eventName)
    return false
  }

  const body: Record<string, unknown> = {
    data: [
      {
        event_name: event.eventName,
        event_time: event.eventTime ?? Math.floor(Date.now() / 1000),
        event_id: event.eventId,
        action_source: event.actionSource ?? 'website',
        event_source_url: event.eventSourceUrl || undefined,
        user_data: buildUserData(event.user),
        custom_data: event.customData
          ? { currency: META_CURRENCY, ...event.customData }
          : undefined,
      },
    ],
  }
  if (process.env.META_TEST_EVENT_CODE) body.test_event_code = process.env.META_TEST_EVENT_CODE

  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${META_PIXEL_ID}/events?access_token=${encodeURIComponent(accessToken)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
        cache: 'no-store',
      }
    )
    if (!res.ok) {
      const err = await res.text()
      console.error(`[meta-capi] ${event.eventName} rejected (${res.status}):`, err)
      return false
    }
    return true
  } catch (error) {
    console.error(`[meta-capi] ${event.eventName} failed:`, error)
    return false
  }
}

/** Reads fbp/fbc/IP/UA from an incoming request (cookies + headers). */
export function getBrowserContext(req: Request, eventSourceUrl?: string | null): MetaBrowserContext {
  const cookieHeader = req.headers.get('cookie') ?? ''
  const cookies = Object.fromEntries(
    cookieHeader
      .split(';')
      .map((c) => c.trim().split('='))
      .filter((p) => p.length >= 2)
      .map(([k, ...v]) => [k, decodeURIComponent(v.join('='))])
  )

  let fbc: string | null = cookies._fbc ?? null
  // Pixel normally sets _fbc itself; fall back to building it from ?fbclid= in the page URL.
  if (!fbc && eventSourceUrl) {
    try {
      const fbclid = new URL(eventSourceUrl).searchParams.get('fbclid')
      if (fbclid) fbc = `fb.1.${Date.now()}.${fbclid}`
    } catch {
      /* ignore bad URL */
    }
  }

  const forwardedFor = req.headers.get('x-forwarded-for')
  const clientIp = forwardedFor?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || null

  return {
    fbp: cookies._fbp ?? null,
    fbc,
    client_ip: clientIp,
    user_agent: req.headers.get('user-agent'),
    event_source_url: eventSourceUrl ?? req.headers.get('referer'),
  }
}

type PurchasePayload = {
  user_id: string
  items: { variant_id: string; product_id?: string; quantity: number; unit_price: number }[]
  shipping_address: Record<string, string>
  total_amount: number
  meta?: MetaBrowserContext
}

/** Server-side Purchase event, sent once per order from whichever path (verify or webhook) created it. */
export function sendPurchaseEvent(orderId: string, payload: PurchasePayload) {
  const addr = payload.shipping_address ?? {}
  const meta = payload.meta ?? {}
  const contents = payload.items.map((i) => ({
    id: i.product_id || i.variant_id,
    quantity: i.quantity,
    item_price: i.unit_price,
  }))

  return sendMetaEvent({
    eventName: 'Purchase',
    eventId: purchaseEventId(orderId),
    eventSourceUrl: meta.event_source_url,
    user: {
      email: addr.email,
      phone: addr.phone,
      firstName: addr.firstName,
      lastName: addr.lastName,
      city: addr.city,
      state: addr.state,
      zip: addr.pincode,
      country: 'in',
      externalId: payload.user_id,
      clientIp: meta.client_ip,
      userAgent: meta.user_agent,
      fbp: meta.fbp,
      fbc: meta.fbc,
    },
    customData: {
      value: Number(payload.total_amount),
      currency: META_CURRENCY,
      content_type: 'product',
      content_ids: [...new Set(contents.map((c) => c.id))],
      contents,
      num_items: contents.reduce((n, c) => n + c.quantity, 0),
      order_id: orderId,
    },
  })
}
