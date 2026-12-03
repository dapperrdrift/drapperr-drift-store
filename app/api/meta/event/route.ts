import { NextRequest, NextResponse, after } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { getBrowserContext, sendMetaEvent } from "@/lib/meta/capi"
import { CLIENT_FORWARDABLE_EVENTS, type MetaCustomData } from "@/lib/meta/config"

// Receives browser-side events and relays them to the Meta Conversions API with
// the same event_id as the Pixel event, so Meta deduplicates the pair.
export async function POST(req: NextRequest) {
  let body: {
    event_name?: string
    event_id?: string
    event_source_url?: string
    custom_data?: MetaCustomData
  }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const { event_name, event_id, event_source_url, custom_data } = body
  if (
    !event_name ||
    !event_id ||
    typeof event_id !== "string" ||
    event_id.length > 100 ||
    !(CLIENT_FORWARDABLE_EVENTS as readonly string[]).includes(event_name)
  ) {
    return NextResponse.json({ error: "Invalid event" }, { status: 400 })
  }

  const browser = getBrowserContext(req, event_source_url)

  // Logged-in shoppers: attach email + user id for better match quality.
  let email: string | null = null
  let externalId: string | null = null
  try {
    const supabase = await createClient()
    const { data } = await supabase.auth.getUser()
    email = data.user?.email ?? null
    externalId = data.user?.id ?? null
  } catch {
    /* anonymous visitor */
  }

  after(() =>
    sendMetaEvent({
      eventName: event_name,
      eventId: event_id,
      eventSourceUrl: browser.event_source_url,
      user: {
        email,
        externalId,
        clientIp: browser.client_ip,
        userAgent: browser.user_agent,
        fbp: browser.fbp,
        fbc: browser.fbc,
      },
      customData: custom_data,
    })
  )

  return NextResponse.json({ ok: true })
}
