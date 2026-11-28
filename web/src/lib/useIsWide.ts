import { useEffect, useState } from "react"

/*
 * True from 1440 px, where a side panel fits next to the main view. Below
 * that it slides over instead (docs/flow.md, "Responsive").
 */
const WIDE = "(min-width: 1440px)"

export function useIsWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches)
  useEffect(() => {
    const mq = window.matchMedia(WIDE)
    const onChange = () => setWide(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])
  return wide
}
