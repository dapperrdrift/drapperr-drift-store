import { NextRequest, NextResponse } from "next/server"
import { sendMetaEvent, type MetaEventName } from "@/lib/meta-capi"

// Relay for browser-triggered events. Purchase is deliberately NOT accepted here:
// it is only sent from the verified payment handlers so it can't be spoofed.
const ALLOWED: MetaEventName[] = ["ViewContent", "AddToCart", "InitiateCheckout"]

export async function POST(req: NextRequest) {
  try {
    const { eventName, eventId, url, customData, email } = await req.json()
    if (!ALLOWED.includes(eventName) || typeof eventId !== "string" || !eventId) {
      return NextResponse.json({ ok: false }, { status: 400 })
    }

    await sendMetaEvent({
      eventName,
      eventId,
      eventSourceUrl: typeof url === "string" ? url : undefined,
      customData: customData && typeof customData === "object" ? customData : undefined,
      user: {
        email: typeof email === "string" ? email : undefined,
        fbp: req.cookies.get("_fbp")?.value,
        fbc: req.cookies.get("_fbc")?.value,
        ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
        userAgent: req.headers.get("user-agent"),
      },
    })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }
}
