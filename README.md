# Formicary

[Play Formicary](https://formicary.pages.dev/)

A client-only, low-poly ant sandbox. There is no victory condition. Try watching the traffic from the two flags to the red mushrooms. Once a line forms, put a rock in the middle and switch on Trails.

## Getting started

Use a modern Node.js release (22.12+ or 24 recommended), npm and a WebGL 2 browser. From the project directory run

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. To verify and serve the optimized version run

```sh
npm run typecheck
npm test -- --reporter=verbose
npm run build
npm run preview
```

Deploy the contents of dist at a web root. Use HTTP so the worker can load. All runtime resources ship together. An open production tab keeps working offline after loading. A cold offline reload needs a local server or a cached copy. There is no service worker.

## Controls

- Drag to pan, right-drag to rotate and scroll to zoom. On touch screens drag one finger to pan or use two to pinch and rotate. The framing button restores the initial camera. Zoom out for the entire map.
- Click a mound with Inspect or select its floating label to enter the full-screen Three.js nest. Drag or use arrow keys to pan. The camera stops at the surface and bedrock, with unrestricted sideways movement. Use the wheel or pinch to zoom. Click or tap the overview to jump to a tunnel. Yellow points show excavation, white squares mark entrances and the rectangle shows the camera. Press Home to return to the entrance. Back or Escape returns to your previous surface camera. Space pauses or resumes time. Choose speed on the surface.
- All colonies start excavating at simulation tick zero, even if you never enter a nest. Workers dig a shaft, widen chambers, uncover the queen and nursery, and join tunnels. Bedrock forms a permanent floor 40 world units below the entrances. Tunnels and chambers stay above the gray rock layer shown on the overview. Workers keep expanding sideways, with no final chamber. The world seed and colony number determine placement, tunnel curves and where workers branch off. Once the first rooms are underway a crew of 100 workers starts a new branch roughly every 4–7 simulated seconds. Dig speed scales with the square root of worker count up to 1.65×. Digging stops without workers or when paused. Leaving the nest keeps it growing until you generate a new world or reload.
- Nests share one underground map. Entrances follow the surface left-to-right order, projected onto a line 39 units apart. The overview colors tunnels by colony. White rings mark junctions, turning red during fights. Select a rival name in the upper right to jump to the encounter.
- The first overlap of excavated passages or chambers per pair becomes a guarded junction. Further crossings share the same ground. Each colony reserves up to one soldier per rival at home. They travel along their own branches to the junction. With both aggression sliders at zero they coexist. Otherwise the higher aggression sets the chance of a hit each second, and relative aggression weights who attacks. A hit costs two of a guard’s twelve health points. Deaths reduce the colony population. New or returning soldiers at home can fill vacancies.
- Workers have dark heads and carry dirt or food. Soldiers have larger dark heads with ivory mandibles and patrol the entrance and queen. Both roles keep the colony color on the abdomen. Counts show the entire colony. Ambient traffic represents a sample of the workforce. Junction guards are individual simulated soldiers and leave the surface while on duty. The renderer reuses a patch of soil around the camera and redraws the excavated network as you travel. Very old nests with many thousands of branches can cost more memory and time to display. Viewing a nest does not affect surface foraging or birth timing.
- Queens relocate automatically. Once her first chamber is finished, a queen checks once a simulated second for entrance raids and nearby tunnel fights. A rival soldier at or adjacent to the entrance raises an eight-second alarm. Within 24 world units of a threat she seeks a finished chamber at least four units farther from the nearest danger. She favors shorter trips, avoids crossing active fights and waits if no safer destination exists. The shaft, nursery and primary food store stay reserved. Once she settles outside her original chamber, surface raids deal half damage to her. Food remains exposed.
- Follow queen controls the camera only. The gold dot on the overview tracks her, and the nest displays the cause of a retreat. Pan to stop following. The simulation handles evacuation even while watching the surface.
- Each nest starts with one egg, larva and pupa. Each stage lasts three simulated seconds when reserves exceed ten. A hatch costs two food and adds a worker or soldier to the colony. Use Pause egg laying in the surface colony settings to let the current brood finish without starting new eggs. This setting is local to the current nest and resets on world generation.
- Wheel, pinch, zoom buttons and ant inspection ease toward the requested zoom level. Wheel zoom keeps the point under the pointer in place.
- Inspect follows the nearest visible ant within 14 screen pixels of a click and shows its role, activity and energy. Click the readout or move the camera to stop following. Escape returns to Inspect.
- Food adds 200 units. Rock and Water replace a tile and clear its food. Erase clears food and restores grass. Nest centers are protected. Spawn adds ten ants from the selected living colony on accessible terrain. An isolated tile can trap them.
- Trails toggles one colony's home, food or alarm field. Larger colored patches indicate more scent. Use the selectors just above the toolbar.
- Click a colony row to change its behavior live. Soldier ratio is a probability for new ants. Aggression increases attacks and alarm response. Exploration raises the probability of ignoring trails, especially faint ones.
- The chart button shows a minute of half-second samples in real time. Series follow the colony colors. Trip length counts grid moves for each completed food round trip, averaged over up to the last 100 deliveries. Diagonals count once. Empty history displays zero. FPS measures animation callbacks.
- Pause with Space or the pause button. Choose 1×, 4× or 16× to resume. Tools work while paused.
- Use the gear to edit the world. Save stores one configuration including current colony policies in localStorage. Load fills the form. Generate world applies it and restarts from tick zero. Positions, terrain edits, playback speed and graph history are transient. The simulation keeps running behind the dialog unless paused.

## Design choices

- The default Meadow seed starts two colonies of 120 each. The map is a 48, 72 or 96 cell square. Water, rock and food sliders are relative generation intensities. A seeded winding creek, waves of elevation and soil, and scattered outcrops vary the surface. Even at zero food abundance each nest has a finite starter patch and a guaranteed dry approach. Higher abundance also adds wild patches and increases respawn probability every 12 simulated seconds. Player edits can cut all routes.
- src/gen contains seed hashing, the pseudorandom generator and world creation. Terrain, decorative geometry and ant decisions use separate streams. Replaying the same seed and settings produces the same state at a given tick with the same edits in the same order at the same ticks. Browser event timing can change which tick receives a live edit.
- src/sim has no browser or rendering dependencies. The worker in src/worker.ts advances fixed 1/12 second ticks, limits catch-up after stalls and sends compact ant snapshots. Rendering interpolates them. Background tab throttling or overload can slow simulated time.
- Ants evaluate up to eight neighboring cells without cutting blocked corners. Soil is quickest, grass intermediate and sand slowest. Directional inertia and seeded noise drive exploration. A loop-erased memory of the ant's own outbound walk assists its return. Lost ants switch to homing after 95 moves or on low energy. If a remembered step is blocked they use nearby home scent and wandering. There is no map search or global food targeting.
- Each colony has independent Float32 grids. Workers returning with food lay a stronger signal for shorter trips. Outbound traffic leaves home scent. Twice a simulated second scent mixes with passable neighbors and decays. Alarm dissipates faster. Soldiers patrol food trails and respond to local conflict. They can steal food and attack a queen on contact. Workers flee enemy soldiers.
- Each ant has 100 simulated seconds of energy when full. Returning hungry ants spend 0.2 store units to refill. Queens consume 0.1 per second and spend two units per hatch, normally every three seconds while laying with adequate food. Queen death by starvation or combat ends the whole colony. Initial population includes the queen. The simulation caps total population at 5,000.
- src/render builds the terrain, nests, mushrooms, vegetation and instanced ants procedurally. Soft contact shadows use generated radial textures. Close views add two animated tripods of legs. src/ui uses plain HTML/CSS and Lucide interface icons. There are no downloaded scene assets.

## Verification and limits

The Vitest suite checks repeatability, 400 nest-to-food connections over 100 seeds, route choice, trip trends, obstruction recovery, mid-step edits, food renewal, starvation, births and raids. For the fork test, seeds 0–9 each use two equally accessible corridors of 28 and 42 moves leading to the same food. Count outbound midpoint crossings after tick 500 through 1,600. Blocking the short route after tick 900 leaves the long one open. The trend test averages ten single-colony maps equally at ticks 400 and 1,200. Trips can lengthen after local food runs out.

To reproduce a browser load test, use a 1280 × 720 viewport, Meadow, two nests and 1,200 ants per nest. Open Live graphs at 1× and record both population and frame rate for 30 seconds. Combat and births change the population. Hardware, viewport and refresh limits affect results.

Ants can overlap, especially in busy lanes. Local decisions do not guarantee escape from every dead end or discovery of every reachable patch. Food may respawn on islands. The logical grid is regular while the visible terrain has slightly irregular edges. Small alignment differences and shadows clipping into steep slopes are possible. Terrain edits rebuild the static landscape and may briefly hitch on slower machines.
