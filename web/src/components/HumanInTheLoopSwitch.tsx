import { useState } from "react"
import { Switch } from "@/components/ui/switch"
import { useSettings } from "@/store/settings"
import { HitlOffDialog } from "./HitlOffDialog"

/** The global switch. Turning it off goes through the warning first. */
export function HumanInTheLoopSwitch({ id = "hitl" }: { id?: string }) {
  const on = useSettings((s) => s.humanInTheLoop)
  const setOn = useSettings((s) => s.setHumanInTheLoop)
  const [asking, setAsking] = useState(false)

  return (
    <>
      <label htmlFor={id} className="flex cursor-pointer items-center gap-2 text-xs text-text-2">
        <Switch id={id} checked={on} onCheckedChange={(next) => (next ? setOn(true) : setAsking(true))} />
        Human in the loop
      </label>
      <HitlOffDialog
        open={asking}
        onKeep={() => setAsking(false)}
        onTurnOff={() => {
          setOn(false)
          setAsking(false)
        }}
      />
    </>
  )
}
