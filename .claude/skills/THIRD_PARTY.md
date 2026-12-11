# Third-party Claude Code skills

These skills are copied unchanged from their upstream repositories so Claude Code picks them up
for anyone working in this repo. They are design and animation guidance for the frontend redesign.
Each upstream license is in `_licenses/`. Lint, Prettier, and `tsc` ignore this folder.

| Skill folder(s) | Upstream | Commit | License |
| --- | --- | --- | --- |
| `ui-ux-pro-max` | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | 95b29e8 | MIT |
| `impeccable` | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | bc91dce | Apache 2.0 |
| `design-taste-frontend` (Taste Skill) | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | 952435f | MIT |
| `design-dna` | [zanwei/design-dna](https://github.com/zanwei/design-dna) | 593e39b | MIT |
| `motion-design` | [LottieFiles/motion-design-skill](https://github.com/LottieFiles/motion-design-skill) | d77a9fc | MIT |
| `gsap-*` (8 skills) | [greensock/gsap-skills](https://github.com/greensock/gsap-skills) (official GSAP) | aed9cfd | MIT |
| `threejs-*` (13 skills) | [cloudai-x/threejs-skills](https://github.com/cloudai-x/threejs-skills) | 0e18186 | MIT |
| `frontend-design` | [anthropics/skills](https://github.com/anthropics/skills) (official Anthropic) | c82f95b | see `frontend-design/LICENSE.txt` |
| `emil-design-eng`, `animate`, `choreograph`, `animation-performance`, `animation-vocabulary`, `apple-design`, `review-animations`, `improve-animations`, `interrupt-ui`, `find-animation-opportunities`, `remove-animations`, `gestures`, `fix-layout-shift`, `break-ui`, `learn-taste`, `pick-ui-library`, `prototype`, `ask-emil`, `mobile-native` | [emilkowalski/skills](https://github.com/emilkowalski/skills) | 8191efe | MIT |
| `web-design-guidelines`, `react-best-practices`, `composition-patterns` | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | 18e8440 | MIT |

## Things to know

- **impeccable** ships a launcher (`impeccable/scripts/impeccable`) that downloads its engine binary
  from the project's own GitHub releases the first time it runs, and checks it against the SHA-256
  digests pinned in `impeccable/scripts/engine-checksums.txt`.
- **design-taste-frontend** declares a Claude Code `Stop` hook that runs `scripts/gate.mjs` with
  Node. It exits right away unless a Taste build is active (`.taste-skill/build.json`). Its checks
  need Node 22+ and a Chromium browser. The skill is about 40 MB because it bundles photos, icons,
  and components. It is tuned for marketing sites, so for dashboard screens lean on `impeccable`
  (Operate mode) and `ui-ux-pro-max` first.
- **design-dna** runs `npm install` inside its own `scripts/` folder (for `sharp`) only when you ask
  it to measure colors from a reference image.
- **ui-ux-pro-max** runs local Python 3 search scripts with no network access or extra packages.

## Updating

Re-clone the upstream repo, replace the skill folder, read the diff, and update the commit above.
