# Confetti.exe

# yo btw this is made entirely by codex, this was just for fun. the below readme is directly from gpt 6.3 astra

Run this command from the project directory and open [localhost:8000](http://localhost:8000).

```sh
python3 -m http.server 8000
```

The site includes its artwork and fonts. It needs no package install or build step.

## Play

- Click **POP!** or press **Space**. Uncheck **Emitter → Show POP! button** for an unobstructed view. **Space** still works. **Rain** keeps a circulating population and lets you add bursts over it.
- Drag **Confetti count** to add or remove pieces immediately. In Rain, it changes the circulating population and leaves bursts alone. In Burst, it adjusts the newest burst or the idle preview. Surviving pieces keep their motion. **Burst power** adjusts the remaining launch impulse of flakes in flight.
- Drag across the scene to push, pull, swirl, or blow flakes. Enable **Physics → Always on** to apply the force wherever your cursor moves over the scene. Moving onto the controls suspends it. Adjust strength and radius under **More physics**.
- Change a color by clicking its swatch. Under **Advanced** you can change the shape, thickness, metallic response, reflections, index of refraction, transmission, and ray samples.
- The bottom toolbar controls playback, speed, PNG export, and window visibility. **P** pauses, **C** clears, and **H** toggles controls.
- Drag windows by their title bars and double-click to collapse. **View** opens individual windows or resets the layout. On phones the windows start closed.
- Click the renderer name in the top bar for scene and resolution settings.

## Personalize the desktop

Open **Scenes** for thumbnail previews of the meadow, alpine lake, neon railway, Saturn outpost, floating castles, coral reef, lantern festival, and circuit board. **Surprise me** picks another illustrated scene. The wallpaper is also used in the optical effects and PNG export.

**Cursors** starts on **System** for a fresh visit and after a reset. System never captures the mouse. Pick the large retro arrow, shooting star, heart wand, rocket, or targeting reticle to request browser Pointer Lock. Allow capture if prompted. The custom pointer works across the scene, menus, and windows. While captured, select lists and RGB color controls open inside the page. Press **Esc** to release the mouse. Click the scene to recapture. On small screens both pickers are available in **View**.

The browser releases capture on reload. A saved custom design waits for a click on the scene or **Capture mouse**. If capture is unavailable or denied, the system pointer remains usable.

Settings, desktop and phone layouts, sound, and playback speed save automatically to localStorage for this browser and site address. Use the same hostname and port when returning. Rain starts fresh on reload. A paused rain session or one with more than 1,000,000 pieces waits for **Play** so a stress test cannot immediately restart at that load. Live bursts and benchmark runs are temporary.

**File → Reset all settings** restores defaults and clears this app’s stored preferences. **View → Reset layout** only rearranges the windows.

## Stress testing

The slider spans 1 to 1,000,000. Enter any nonnegative whole number in the count field and press Enter. Typed counts resize active rain on commit. In Burst mode, typing sets the next launch count without starting a large load. WebGPU queues large requests in chunks. A **+…** beside the live particle count indicates pending work. Hover over it for the queued count. Loading waits when frames take over 100 ms. The active count includes pieces outside the viewport until their burst expires.

**File → GPU benchmark** replaces the scene with rain for 10 seconds. The first two seconds warm up the renderer. The results show average FPS, the FPS equivalent of the mean duration of the slowest 1% of frames, peak simulated count, and backing resolution. Keep the tab visible and settings fixed during comparisons. FPS can be display-limited. GPU time uses timestamp queries when available and measures the simulation and rendering passes.

Particle count primarily increases simulation and geometry work. Larger flakes, more samples, higher resolution, and transmissive materials increase shading work. Each simulated WebGPU particle uses 48 bytes of state in addition to render targets and other resources. Extreme loads can exhaust memory or stall the browser. Increase gradually and press **C** to clear queued and active particles.

## Rendering notes

WebGPU compute updates positions, tumble, gravity, air resistance, wind, flutter, pointer forces, and floor bounce. The fragment shader traces orthographic rays against oriented boxes or cylinders, with reflections and refraction sampled from the scene environment. Opaque flakes use depth testing. Translucent flakes use approximate alpha compositing. Flakes do not trace secondary rays into one another or collide with each other.

If WebGPU is unavailable, Canvas 2D provides simplified animation and shading with a 60,000-piece compatibility limit. Use a WebGPU-capable browser for the optical controls and GPU benchmark.

Inter and Press Start 2P are distributed under the licenses in `assets/`.
