import { useEffect } from "react"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { supportsFolderAccess } from "@/lib/folder"
import { useTextSize } from "@/lib/useTextSize"
import { BrowserCheck } from "@/screens/BrowserCheck"
import { Shell } from "@/screens/Shell"
import { ROOT_FOR_TEXT } from "@/store/settings"

export default function App() {
  const { px } = useTextSize()
  useEffect(() => {
    document.documentElement.style.fontSize = `${ROOT_FOR_TEXT(px)}px`
  }, [px])

  return (
    <TooltipProvider delayDuration={300}>
      {supportsFolderAccess() ? <Shell /> : <BrowserCheck />}
      <Toaster position="bottom-center" />
    </TooltipProvider>
  )
}
