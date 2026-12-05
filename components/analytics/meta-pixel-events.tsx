"use client"

import { useEffect, useRef } from "react"
import { usePathname } from "next/navigation"
import { trackMetaEvent } from "@/lib/meta/pixel"
import type { MetaCustomData } from "@/lib/meta/config"

/**
 * Fires PageView (Pixel + CAPI) on the first load and on every client-side
 * route change — the Pixel base code alone only counts the initial hard load.
 */
export function MetaPixelPageView() {
  const pathname = usePathname()
  const lastTracked = useRef<string | null>(null)

  useEffect(() => {
    if (pathname?.startsWith("/admin")) return // keep staff traffic out of ad data
    const url = window.location.pathname + window.location.search
    if (lastTracked.current === url) return // guards React strict-mode double effects
    lastTracked.current = url
    trackMetaEvent("PageView")
  }, [pathname])

  return null
}

/** Drop into a server-rendered page to fire ViewContent once for that product. */
export function MetaViewContent({ data }: { data: MetaCustomData }) {
  const key = data.content_ids?.join(",") ?? ""
  const sent = useRef<string | null>(null)

  useEffect(() => {
    if (sent.current === key) return
    sent.current = key
    trackMetaEvent("ViewContent", data)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return null
}
