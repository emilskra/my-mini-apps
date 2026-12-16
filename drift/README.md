# Sideways

A freestyle 2D driving playground built with Canvas, plain CSS, and JavaScript. Open `index.html` directly or serve the repository with any static server. No installation or build step is required, and there are no external assets or network dependencies.

The parking lot and circuit share a connected map. The location buttons reset the car in either area; you can also drive between them. Grass slows the car, parked cars and planters are solid, and cones can be pushed around. There are no scores, goals, laps, or timers.

| Control | Action |
| --- | --- |
| WASD or arrow keys | Accelerate, brake/reverse, and steer |
| Space | Handbrake |
| R | Reset in the current area |
| V | Toggle the park overview |
| M | Toggle engine and tire sound |
| H | Driving controls |
| T | Open/close live drift settings |
| Escape | Pause/resume |

On touchscreens, hold the steering and pedal buttons together. Sound starts muted and requires a button press. Switching tabs or leaving the window pauses driving and releases all held controls.

`Fresh asphalt` clears tire marks and puts the cones back. Tire marks and driving state last only for the current visit.

The **Tune** panel changes handling immediately, without restarting the car. It includes normal and drift grip, drift onset and rotation, steering strength and response, high-speed steering reduction, handbrake behavior, engine power, rolling resistance, and brake strength. Multipliers marked `×` are relative to the underlying model; other values are its grip, damping, and response coefficients. Each control explains which direction to adjust it.

Changes are saved in this browser when local storage is available. **Copy setup** exports the full versioned JSON setup to share when the car feels right; the expandable setup text also supports manual copying. **Restore original** restores the original handling and offers **Undo restore**. Neither action resets the car. Resetting the car with R or switching areas keeps your tuning.

WASD works with sliders focused. Arrow keys adjust a focused slider or numeric field; click the asphalt or press Escape to return keyboard focus to driving. Numeric and copy-text fields do not trigger driving shortcuts while being edited.

- `physics.js`: fixed-step driving model and solid obstacle response.
- `tuning.js`: live controls, saved settings, restore/undo, and setup export.
- `game.js`: map, rendering, camera, keyboard/touch input, tire marks, smoke, and synthesized audio.
- `style.css`: desktop and mobile interface.

Run the dependency-free physics checks with `node drift/physics.test.cjs` from the repository root.
