# Beatmatch mastery

Practice matching the speed and timing of two drum loops with on-screen controls or a MIDI controller.

1. Choose a pattern and start a session. Timing indicators are hidden by default for ear training.
2. Play both decks. Adjust their tempo, then nudge either deck earlier or later to line up the beats.
3. Score while both decks are playing to reveal the hidden tempo, the BPM difference, and the beat alignment error in milliseconds.

## Development

Use Node.js 20.19+ or 22.12+ (including newer releases).

```sh
npm ci
npm run dev
```

The first dev/build run downloads controller mappings from the Mixxx revision pinned in `etc/mixxx_mappings.sh`. It requires Git and network access. Later runs reuse `public/controllers` until the pin changes. The app runs at http://localhost:8080.

```sh
npm test            # Regression tests
npm run lint       # Check formatting and lint without changing files
npm run lint:fix   # Apply formatting and safe lint fixes
npm run typecheck
npm run build      # Generate mappings, check types, and build production assets
```

The UI targets Safari 16.4+, Chrome 111+, and Firefox 128+ with [Tailwind CSS 4](https://tailwindcss.com/docs/upgrade-guide#browser-requirements).

MIDI access needs browser permission and a secure context (HTTPS or localhost). The mapping picker includes presets that pass a browser-adapter initialization check with simulated MIDI output. Individual controls and hardware behavior vary because the adapter implements a subset of Mixxx's scripting API. Mapping errors appear in the MIDI panel.

Run `npm run setup:controllers` before `npm test` to include the bundled mapping tests. Run both when changing the Mixxx revision.

## Thanks to

- [Lovable](https://lovable.dev/) for getting the project bootstrapped very fast
- [Mixxx](https://github.com/mixxxdj/mixxx) for DJ controller MIDI mappings
- [djcontroller.js](https://github.com/fwcd/djcontroller.js) for showing how to use those mappings
- [web-808](https://github.com/ggyshay/web-808) for instruments
