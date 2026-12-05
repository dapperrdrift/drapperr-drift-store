"use client"

import { useEffect } from "react"
import { trackMetaEvent } from "@/lib/meta-pixel"

export function ViewContentTracker({ productId, name, value }: { productId: string; name: string; value: number }) {
  useEffect(() => {
    trackMetaEvent("ViewContent", { content_ids: [productId], content_name: name, content_type: "product", value, currency: "INR" })
  }, [productId, name, value])
  return null
}
