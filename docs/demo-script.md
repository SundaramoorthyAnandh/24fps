# 24fps demo video: script (3 minutes or less)

The submission asks for a demo of 3 minutes or less. This script runs about
2:50. Each scene says what is on screen, what to click, and one line to say.
Say the lines in your own words; the timings matter more than the wording.

Record with your Mac: press **⌘⇧5**, choose **Record Selected Portion**, drag
the frame around the browser window, open **Options** and pick your
microphone, then **Record**. Stop with the button in the menu bar. Trim the
start and end in QuickTime with **⌘T**.

Before you record, do the setup at the end of this file.

---

## 1. The problem (0:00 – 0:15)

**Screen:** the Stories screen, with the Video 1 card.

**Say:** "Track 4 turns approved shots into video clips in sync with their
voice lines. 24fps is the pipeline that does it: an AI agent prepares every
shot, a person approves every paid step, and LTX-2.5 renders on Modal."

## 2. The story and its assets (0:15 – 0:45)

**Click:** **Open** on Video 1. The Assets screen opens in **Tab view**.

**Show, in order:**
1. **Summary** tab: one row per shot, with a tick or a cross for image,
   voice and characters.
2. **Shot images** tab: thumbnails, folded by scene. Type `SH05` in the
   filter.
3. **Agent findings** tab: problems first, each with what to do.
4. Click **Folder view** once, then back to **Tab view**.

**Say:** "Every story is one folder: the Shot Planner PDF, the character
pictures, the shot images and the voice lines. 'Validate with agent' reads the
planner into scenes and shots in one OpenAI call, matches every file to its
shot and says what's missing. Hidden and unusable files never reach the
agent."

**Do not** press "Validate again" on camera (see the setup notes).

## 3. Characters (0:45 – 1:10)

**Click:** **Go to Scenes**, then **S01**, then shot **S01_SH05**. In the panel on
the right, scroll to **Characters**.

**Show:** the Shaman ticked, "Face is seen: send their pictures" with his two
reference pictures, and his look written out.

**Say:** "The video model only sees the first frame, so anyone not in it got
invented. Now the agent matches the character references to every shot, and
the Shaman's pictures and look go into the render. Words alone gave the wrong
face; words and pictures together give the real one."

## 4. The recipe and a render (1:10 – 1:50)

**Click:** a shot that is waiting ("Your call"), for example **S01_SH04**.

**Show:**
1. The recipe: voice, length fitted to the voice, frames, size, the cost
   estimate, the editable prompt.
2. Click **Approve and render**. The dialog asks "Are you sure you want to
   approve this recipe?" with the cost. Click **Go ahead**.
3. The panel turns to **Rendering on Modal**, with the timer, the cost so
   far, and **Stop render**. Point at the top bar: **Pause**, **Run**,
   **Credit left**.

**Say:** "Nothing that costs money happens without a person. Approving asks
first and shows the price. While it renders you can pause the queue or stop a
render, and the meter counts what's spent. Up to three renders run at once,
and a spending cap stops the queue."

This starts one real render (about $0.14). Let it run; you don't need to wait
for it on camera.

## 5. Review, redo and takes (1:50 – 2:20)

**Click:** a shot with a finished clip waiting for review, for example
**S01_SH02**.

**Show:**
1. The clip playing in **Clip review**.
2. **Redo this clip**: type "slower camera move" in "What should change?",
   click **Rewrite the prompt**, show the new prompt. Click **Cancel** (no
   render).
3. Click **Approve clip**, then **Go ahead** in the dialog.

**Say:** "Every clip is reviewed. A redo can be a prompt edit or a plain
instruction the agent turns into a new prompt, and every take is kept, so a
redo never loses the clip before it. An approval can be taken back."

## 6. Stitch the film (2:20 – 2:45)

**Click:** **Stitch this scene** (top right of the shot list).

**Show:**
1. The list: each shot with its **Approved** or **Not approved yet** badge,
   and the tick boxes. Untick one shot.
2. Click **Stitch N shots**. Wait for it (a few seconds).
3. The finished film plays in the dialog, with "Saved outs/film/…".

**Say:** "Stitch joins the approved clips in shot order, right in the
browser: it adds the black shots, trims each clip to its planned length and
applies the planner's fades. The film is saved to outs/film, never over an
earlier one."

## 7. Close (2:45 – 2:55)

**Screen:** the film still playing, or the Scenes screen.

**Say:** "A person in the loop at every paid step, keys never committed, and
every cost counted. That's 24fps."

---

## Setup before you record (about 15 minutes, about $0.45)

Do these in the browser you'll film, at http://localhost:5173.

1. **Reload the app** and open **Video 1**. If Chrome asks, allow the folder.
2. **Don't press "Validate with agent" again.** It rebuilds the shot list
   from the planner and drops every shot's progress, including approvals and
   the link to its clip. Your clips for SH02 to SH05 are still on disk, but
   the run no longer points at them because of this.
3. **Pick the film folder:** Settings (gear) → **Film folder** → **Choose
   folder** → pick `24fps/outs`.
4. **Render two clips for the Stitch scene**, so it has two approved clips of
   the same size: approve **S01_SH02** and **S01_SH03** (about $0.14 each,
   about 2 minutes, both at once). When they finish, approve both clips.
   `S01_SH01` is 1344×576 and the new clips are 1920×832; Stitch refuses to
   join different sizes, so **untick S01_SH01** in the Stitch list on camera.
   That doubles as the tick-box demo.
5. **Leave one shot waiting** for the render scene, for example S01_SH04,
   and leave **S01_SH05** with its characters matched for scene 3.
6. **Do one dry run** of scenes 5 and 6 so the agent's prompt rewrite and
   the stitch are already warm. ffmpeg loads once per visit.
7. **Clean the screen:** close other tabs, hide the bookmarks bar (⌘⇧B), set
   the window to about 1920×1080, and in Settings leave **Text size** on Auto.
   Turn on Do Not Disturb.

Total spend: about $0.28 for the two clips in setup, plus $0.14 for the
render started on camera.
