import { META_CURRENCY, type ClientForwardableEvent, type MetaCustomData } from './config'

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    fbq?: (...args: any[]) => void
  }
}

const newEventId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`

const withCurrency = (data?: MetaCustomData) =>
  data && data.value !== undefined ? { currency: META_CURRENCY, ...data } : data

/** Fires a browser-only Pixel event (no server forward). Used for Purchase, which the server sends itself. */
export function trackPixelOnly(eventName: string, data?: MetaCustomData, eventId?: string) {
  if (typeof window === 'undefined' || !window.fbq) return
  window.fbq('track', eventName, withCurrency(data) ?? {}, eventId ? { eventID: eventId } : undefined)
}

/**
 * Fires a standard event through BOTH the browser Pixel and the Conversions API,
 * sharing one event_id so Meta deduplicates them.
 */
export function trackMetaEvent(eventName: ClientForwardableEvent, data?: MetaCustomData) {
  if (typeof window === 'undefined') return
  const eventId = newEventId()
  const customData = withCurrency(data)

  window.fbq?.('track', eventName, customData ?? {}, { eventID: eventId })

  try {
    fetch('/api/meta/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        event_name: eventName,
        event_id: eventId,
        event_source_url: window.location.href,
        custom_data: customData,
      }),
    }).catch(() => {})
  } catch {
    /* tracking must never break the page */
  }
}
