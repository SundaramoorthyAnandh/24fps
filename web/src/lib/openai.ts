/*
 * The browser's only line to OpenAI (docs/flow.md, decision 14). The key is
 * read from Settings and sent to api.openai.com and nowhere else.
 */

const OPENAI_URL = "https://api.openai.com/v1"

/** Used until the key is checked and the best model it can reach is known. */
export const DEFAULT_AGENT_MODEL = "gpt-6.2-sol"

/*
 * The models we would pick first, best for this job at the top: they read
 * images, answer in a fixed format, and cost little. OpenAI renames its
 * families every release, so anything we don't know is ranked by its version
 * number instead and lands after these.
 */
const PREFERRED = [
  "gpt-6.2-sol",
  "gpt-6.2-astra",
  "gpt-6.1-terra",
  "gpt-6.2-luna",
  "gpt-6-luna",
  "gpt-5.6-terra",
  "gpt-5.6-sol",
  "gpt-5.6-luna",
]

/** Models that can't do the agent's job: sound, pictures out, embeddings, moderation. */
const NOT_FOR_US = /embed|whisper|tts|audio|realtime|image|dall|moderation|transcribe|sora|video|guard|search|computer/

function versionOf(id: string): number {
  const m = /^gpt-(\d+)(?:\.(\d+))?/.exec(id)
  return m ? Number(m[1]) + Number(m[2] ?? 0) / 100 : 0
}

/** Newest family first; inside a family, the models we know are best for this job. */
function rank(id: string): number {
  const preferred = PREFERRED.indexOf(id)
  return -versionOf(id) * 100 + (preferred >= 0 ? preferred : 50)
}

/** The models from this key that can read a script and a picture, best first. */
export function usableModels(ids: string[]): string[] {
  return ids.filter((id) => id.startsWith("gpt-") && !NOT_FOR_US.test(id)).sort((a, b) => rank(a) - rank(b))
}

/** The one we recommend out of what the key can reach. */
export function suggestModel(ids: string[]): string | null {
  return usableModels(ids)[0] ?? null
}

export interface KeyCheck {
  ok: boolean
  message: string
  /** What this key can use, best first. Empty until a check succeeds. */
  models: string[]
  suggested?: string
}

/**
 * Checks the key and finds the models it can use. Costs nothing: listing
 * models is free.
 */
export async function checkKey(key: string): Promise<KeyCheck> {
  if (!key) return { ok: false, message: "No key saved yet.", models: [] }
  let res: Response
  try {
    res = await fetch(`${OPENAI_URL}/models`, { headers: { Authorization: `Bearer ${key}` } })
  } catch {
    return { ok: false, message: "Couldn't reach OpenAI. Check your connection.", models: [] }
  }
  if (res.status === 401)
    return { ok: false, message: "OpenAI refused this key. Paste it again, or make a new one.", models: [] }
  if (res.status === 429)
    return { ok: false, message: "OpenAI says this key has no credit left, or it asked too often.", models: [] }
  if (!res.ok) return { ok: false, message: `OpenAI answered ${res.status}. Try again in a minute.`, models: [] }

  const body = (await res.json()) as { data?: { id: string }[] }
  const models = usableModels((body.data ?? []).map((m) => m.id))
  if (models.length === 0)
    return { ok: false, message: "The key works, but it can't use any model that reads scripts and pictures.", models: [] }
  return {
    ok: true,
    message: `The key works. It can use ${models.length} models; ${models[0]} is the best for this.`,
    models,
    suggested: models[0],
  }
}
