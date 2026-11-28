import type { Project, Shot } from "@/types"

/*
 * Character references (docs/flow.md, decision 45). The video model sees one
 * first frame, so anyone who isn't in it gets invented. For each shot we send
 * a sheet of the characters whose faces are seen, plus their look in the
 * prompt. Tested on Sintel: the sheet alone or the words alone don't hold the
 * face; together they do. Fewer pictures on the sheet hold better.
 */

const PICTURES_EACH = 2

/** The pictures that go on this shot's sheet, face first. */
export function sheetPictures(shot: Shot, project: Project): string[] {
  return (shot.seen ?? [])
    .filter((s) => s.picture)
    .flatMap((s) => {
      const pictures = project.cast?.find((c) => c.name === s.name)?.pictures ?? []
      const isFace = (p: string) => (/face/i.test(p.split("/").pop() ?? "") ? 0 : 1)
      return [...pictures].sort((a, b) => isFace(a) - isFace(b)).slice(0, PICTURES_EACH)
    })
}

/** Whole pictures side by side on black, at the render size; nothing is cropped. */
export async function buildSheet(files: File[], width: number, height: number): Promise<File> {
  const gap = 16
  const images = await Promise.all(files.map((f) => createImageBitmap(f)))
  // The column count that leaves the pictures largest.
  const aspect = images[0].width / images[0].height
  const roomFor = (cols: number) => Math.min((width / cols - gap) / aspect, height / Math.ceil(images.length / cols) - gap)
  let cols = 1
  for (let c = 2; c <= images.length; c++) if (roomFor(c) > roomFor(cols)) cols = c
  const cellW = width / cols
  const cellH = height / Math.ceil(images.length / cols)

  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext("2d")!
  g.fillStyle = "#000"
  g.fillRect(0, 0, width, height)
  g.imageSmoothingQuality = "high"
  images.forEach((im, i) => {
    const k = Math.min((cellW - gap) / im.width, (cellH - gap) / im.height)
    const w = im.width * k
    const h = im.height * k
    g.drawImage(im, (i % cols) * cellW + (cellW - w) / 2, Math.floor(i / cols) * cellH + (cellH - h) / 2, w, h)
    im.close()
  })
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"))
  if (!blob) throw new Error("Couldn't build the character sheet.")
  return new File([blob], "character_sheet.png", { type: "image/png" })
}

/** A picture shrunk to a JPEG data URL, small enough to send to the agent. */
export async function smallDataUrl(file: File, longSide: number): Promise<string> {
  const im = await createImageBitmap(file)
  const k = Math.min(1, longSide / Math.max(im.width, im.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(im.width * k)
  canvas.height = Math.round(im.height * k)
  canvas.getContext("2d")!.drawImage(im, 0, 0, canvas.width, canvas.height)
  im.close()
  return canvas.toDataURL("image/jpeg", 0.85)
}
