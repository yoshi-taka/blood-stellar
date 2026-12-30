# Stellar Defense: Blood Types

Extract the whole archive. Keep `typed/` next to the executable. The
game uses the bundled Blood compiler to read these rules during play.

Open a terminal in the extracted folder:

- **macOS 15+ (Apple Silicon):** `./stellar`. The build is not notarized.
  If macOS blocks it, verify the download and its source before using
  System Settings → Privacy & Security → Open Anyway.
- **Linux x86-64:** `./stellar`. Keep `libwgpu_native.so` in this folder.
  Use a graphical session with Wayland or X11 and a Vulkan driver.
  `ldd ./stellar` lists required libraries. OpenAL sound is optional.
- **Windows x86-64 (experimental):** `.\stellar.exe` in PowerShell.

On macOS or Linux, if extraction lost the executable bit, run
`chmod +x ./stellar` once. To check the bundled compiler without opening
a window, add `--compiler-version` to the launch command.

## First game

Choose **1** (Easy / Slow), **2** (Normal / Medium) or **3** (Hard / Fast).
These are three estimates of the original Atari BASIC speed. Press **Enter**
to start, then tap **Z** during the wave intro for a 290-point opening hit.

Move with **A/D** or **←/→**. Fire with **Space**. **Z/C** move and fire
in one turn. You have 75 shots per wave. Early hits score more points.
Each invader that reaches the bottom costs one human.

**P** pauses, **M** toggles sound, **N** restarts and **Q** quits.

Based on Mike Colvin's *Stellar Defense*, ANTIC, February 1983.
