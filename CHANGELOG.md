# Changelog

Notable changes to Mere Graph Studio, newest first.

## 0.4.1 - 2026-12-30

- **Desktop settings** opens over the editor. When you close it, your workflow,
  the open tab, and your undo history are as you left them. Before, a saved
  workflow closed, and the editor started over. If you choose another workspace
  folder, the editor still starts over there and keeps unsaved work.
- The warning about drives that Graph Studio can't read goes away by itself
  after you allow access or connect the drive. **Check again** is still there.
- In **Desktop settings**, **See the latest version** replaces **Get a newer
  version**, which appeared even when you had the latest `mere.run`.
- While `mere.run` is starting, the editor says that it's checking the workflow
  instead of **Ready to run**.
- With a dialog open, the Delete key and dropped files no longer change the
  workflow behind it.

## 0.4.0 - 2026-12-28

### New look

- Graph Studio now shares its colors and type with `mere.run` and its docs, in
  light and dark. It matches your system; to choose one, select **Appearance**
  in the status bar.
- The three header rows are now two, and panels meet the window edges, so the
  canvas has more room.
- Graph Studio has a new icon: a cable car that carries your work from one step
  to the next. It's a sibling of the `mere.run` icon, and the website, link
  previews, and app toolbar match it.
- Notices no longer cover the run controls or the side panels.

### Start here

- New workflows open on a start screen. Say what you want to make, and Studio
  builds the workflow for a picture, video, music, speech, or sound effect.
- Studio suggests an installed model that fits your computer's memory. If you
  need one, you see its download size and license terms before anything
  downloads.
- Six finished examples show what a workflow can do. **Remix** opens the
  workflow that made the result.
- Setup finds `mere.run` for you, and looks again when you come back to the
  window.

### Build

- **Ask** for a change in your own words. Studio lists each edit first, and
  **Undo** takes all of them back in one step. Ask runs on an installed text
  model, in the desktop app only.
- Drop a connection on empty canvas to add a step that fits. Right-click the
  canvas for more actions.
- Copy, cut, paste, and duplicate steps, within a workflow or between two.
- A note on the canvas says what a workflow still needs before it can run, and
  takes you there.
- Search lists the closest name first, so you can type and press Return.

### Run

- Each step shows its stage, step count, and time left while it runs. This needs
  `mere.run` 1.1.0 or later. With older versions, runs look as they did before.
- When a run fails, Studio names the step and the reason.
- In the App view, one click adds the suggested form fields and results. You can
  download the results.

### Files

- The File menu has **Save**, **Save as**, **Open**, and rename.
- Studio asks before anything replaces or closes unsaved work.

### Fixed

- Finished video and audio play in the app.
- When macOS asks to let Studio read an external drive or one of your folders,
  the message says why.
- If Studio can't read a drive where you keep models, it says so and lets you
  check again, instead of only offering to download them.
- With no models installed, **Generate** shows the download and its terms first.
  Before, it started a run that had no model to use.
- Text, image, and other input boxes on the canvas show their connector, so you
  can drag a connection from them.
- Checking a connected machine from the desktop app works.
- Steps moved with the arrow keys stay where you put them.
- Renaming a workflow input no longer changes other inputs whose names start the
  same way.
- Text is at least 11 pixels tall on every main screen, and dark enough to read
  in both appearances.
