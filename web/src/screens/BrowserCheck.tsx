/*
 * Shown when the browser can't open folders (docs/flow.md, screen 1).
 * Chromium browsers only for the core; Google Drive saving comes later.
 */
export function BrowserCheck() {
  return (
    <main className="flex h-full items-center justify-center px-6">
      <div className="max-w-md">
        <p className="tabular text-sm text-neon">24fps</p>
        <h1 className="mt-3 text-xl font-medium text-text-1">Open this in Chrome or Edge</h1>
        <p className="mt-2 text-sm leading-relaxed text-text-2">
          24fps reads your shot files from a folder on this computer and saves every approved clip back into it. Only
          Chrome, Edge and other Chromium browsers let a web page do that.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-text-2">
          Using Brave? Turn on "File System Access API" in brave://flags, then reload.
        </p>
      </div>
    </main>
  )
}
