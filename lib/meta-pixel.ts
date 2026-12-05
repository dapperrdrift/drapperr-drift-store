"use client"

// Browser-side helper: fires the pixel event AND mirrors it to the server
// (Conversions API) with the same event_id so Meta counts it once.

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void
  }
}

type BrowserEvent = "ViewContent" | "AddToCart" | "InitiateCheckout"

export function trackMetaEvent(
  eventName: BrowserEvent,
  customData: Record<string, unknown> = {},
  email?: string,
) {
  if (typeof window === "undefined") return
  const eventId = crypto.randomUUID()

  window.fbq?.("track", eventName, customData, { eventID: eventId })

  fetch("/api/meta/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ eventName, eventId, url: window.location.href, customData, email }),
    keepalive: true,
  }).catch(() => {})
}

/** Purchase pixel event. The server sends the matching CAPI event using the same id (the Razorpay order id). */
export function trackMetaPurchase(eventId: string, value: number, contentIds: string[]) {
  if (typeof window === "undefined") return
  window.fbq?.(
    "track",
    "Purchase",
    { value, currency: "INR", content_ids: contentIds, content_type: "product", num_items: contentIds.length },
    { eventID: eventId },
  )
}
