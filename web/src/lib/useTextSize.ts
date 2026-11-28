import { useEffect, useState } from "react"
import { autoTextSize, useSettings } from "@/store/settings"

/**
 * The text size in use: the slider's value, or the screen's own step while
 * it is left on Auto (docs/flow.md, decision 38). Everything is sized in
 * rem, so the root size carries it through the app, the canvas included.
 */
export function useTextSize(): { px: number; auto: boolean } {
  const chosen = useSettings((s) => s.textSize)
  const [screenWidth, setScreenWidth] = useState(() => window.innerWidth)

  useEffect(() => {
    if (chosen !== null) return
    const onResize = () => setScreenWidth(window.innerWidth)
    window.addEventListener("resize", onResize)
    onResize()
    return () => window.removeEventListener("resize", onResize)
  }, [chosen])

  return { px: chosen ?? autoTextSize(screenWidth), auto: chosen === null }
}
