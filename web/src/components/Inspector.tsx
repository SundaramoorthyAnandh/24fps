import { Volume2 } from "lucide-react"
import { useRun } from "@/store/run"
import type { Project, Shot } from "@/types"
import { LIP_SYNC_LABEL, RECIPE_LABEL, STATE_LABEL, STEP_LABEL, STEPS } from "@/types"
import { cn } from "@/lib/utils"
import { AskResultDialog } from "./inspector/Ask"
import { ShotFrame, VoicePlayer } from "./inspector/ShotMedia"
import { AnsweredQuestions, ApprovedClip, YourCall } from "./inspector/YourCall"

/*
 * The panel for the chosen shot (docs/flow.md, "Inspector"). Whatever the
 * shot is waiting on comes first ("your call"), then its frame and voice from
 * the project folder, the planner details, answers given, and step states.
 */

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 py-1 text-xs">
      <span className="text-text-3">{label}</span>
      <span className="text-text-1">{children}</span>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line px-4 py-3">
      <h3 className="mb-2 text-xs font-medium text-text-2">{title}</h3>
      {children}
    </section>
  )
}

function ShotDetails({ shot, project }: { shot: Shot; project: Project }) {
  const setVoiceSeconds = useRun((s) => s.setVoiceSeconds)
  const voiceTooLong = shot.voice?.seconds !== undefined && shot.voice.seconds > shot.seconds
  const hasAnswers = (shot.questions ?? []).some((q) => q.answer !== undefined)

  return (
    <>
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-baseline justify-between gap-2 pr-8">
          <h2 className="tabular text-sm font-medium">{shot.id}</h2>
          <span className="tabular text-xs text-text-2">{shot.seconds.toFixed(1)} s</span>
        </div>
        <p className="mt-0.5 text-xs text-text-2">
          {shot.framing} · {shot.camera}
        </p>
      </div>

      <YourCall shot={shot} project={project} />
      <ApprovedClip shot={shot} />

      <div className="px-4 pb-3">
        <ShotFrame shot={shot} />
      </div>

      <Section title="Voice">
        {shot.voice ? (
          <>
            <div className="flex items-start gap-2 text-xs">
              <Volume2 className="mt-0.5 size-3.5 shrink-0 text-text-2" aria-hidden />
              <span>
                <span className="text-text-2">{shot.voice.speaker}: </span>
                <span className="text-text-1">"{shot.voice.line}"</span>
              </span>
            </div>
            <VoicePlayer shot={shot} onMeasured={(sec) => setVoiceSeconds(shot.id, sec)} />
            <Row label="Length">
              {shot.voice.seconds !== undefined ? (
                <span className={cn("tabular", voiceTooLong && "text-neon")}>
                  {shot.voice.seconds.toFixed(2)} s{voiceTooLong && " · longer than the shot"}
                </span>
              ) : (
                <span className="text-text-3">Measured once the voice file loads</span>
              )}
            </Row>
          </>
        ) : (
          <p className="text-xs text-text-3">No voice line for this shot.</p>
        )}
      </Section>

      <Section title="From the planner">
        <p className="mb-2 text-xs leading-relaxed text-text-1">{shot.whatWeSee}</p>
        <Row label="Lip sync">{LIP_SYNC_LABEL[shot.lipSync]}</Row>
        <Row label="Emotion">{shot.emotion}</Row>
        <Row label="Sound">{shot.sound}</Row>
        <Row label="Recipe">{RECIPE_LABEL[shot.recipeType]}</Row>
      </Section>

      {hasAnswers && (
        <Section title="Your answers">
          <AnsweredQuestions shot={shot} />
        </Section>
      )}

      <Section title="Steps">
        {STEPS.map((step) => (
          <Row key={step} label={STEP_LABEL[step]}>
            <span
              className={cn(
                shot.steps[step].state === "waiting" && "text-neon",
                shot.steps[step].state === "running" && "text-run",
                shot.steps[step].state === "failed" && "text-err",
                (shot.steps[step].state === "idle" || shot.steps[step].state === "skipped") && "text-text-3",
              )}
            >
              {shot.steps[step].note ?? STATE_LABEL[shot.steps[step].state]}
            </span>
          </Row>
        ))}
      </Section>
    </>
  )
}

export function Inspector() {
  const project = useRun((s) => s.project)
  const shot = useRun((s) => s.project.shots.find((x) => x.id === s.selectedShotId))

  // The notice after an ask sits with the panel, so closing it lands back here.
  if (!shot) {
    return (
      <div className="flex h-full flex-col justify-center px-6 text-center">
        <p className="text-sm text-text-1">Pick a shot</p>
        <p className="mt-1 text-xs text-text-2">Its frame, voice, questions and steps show here.</p>
        <AskResultDialog />
      </div>
    )
  }
  return (
    <>
      <ShotDetails shot={shot} project={project} />
      <AskResultDialog />
    </>
  )
}
