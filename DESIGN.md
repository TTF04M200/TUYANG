# Design System: TuYang Next — Achromatic Retouching Console
**Project ID:** `10318483154920387999`  
**Design System Asset:** `assets/fa62a9fc7dda4b938d3d19b8a4bf009d`

## 1. Visual Theme & Atmosphere
Built for a high-precision, zero-color-cast photography retouching plugin running as a **320px–360px narrow vertical sidebar** inside Adobe Photoshop 2025+ (UXP WebView). The aesthetic merges **achromatic neutrality** with **restrained light-industrial instrumentation**:
- **Zero-Color-Cast Discipline**: Every primary canvas and container stays strictly on neutral charcoal-gray values (`R = G = B`) so retouchers judging skin tones, hair highlights, and lighting transitions never suffer simultaneous contrast bias.
- **Calibrated Instrument Precision**: Compact numbered section indices (`01`, `02`, `03`), 1px hairline dividers, tabular monospace telemetry, and micro corner ticks evoke studio light-meters and optical hardware.
- **Instant Pure-Dark Escape Hatch**: Toggling **纯净暗灰 (`[data-theme="pure-dark"]`)** immediately strips industrial corner ticks, display uppercase accents, and amber highlight tinting, leaving pure native Photoshop dark gray.

## 2. Color Palette & Roles
* **Pure Neutral Dark Charcoal (`#1E1E1E`)**: Base panel canvas, segmented control tracks, and preview viewport wells.
* **Neutral Graphite (`#262626`)**: Primary module card surfaces (`01 采图`, `02 Mock & ColorFix`, `03 无损回贴`).
* **Neutral Slate Gray (`#303030`)**: Elevated interactive surfaces—active segmented tabs, inputs, sliders, and secondary buttons.
* **Hairline Border Gray (`#383838`)**: Default `1px` structural card and control borders.
* **Crisp Focus Gray (`#4E4E4E`)**: Hover and keyboard-focus border elevation.
* **Pure Off-White (`#E8E8E8`)**: Primary headings, active control labels, tabular numbers, and high-contrast Commit CTA fill (`#E8E8E8` surface with `#1E1E1E` ink).
* **Neutral Mid Gray (`#A8A8A8`)**: Secondary parameter labels and control descriptions.
* **Neutral Dim Gray (`#767676`)**: Section indices (`01`, `02`, `03`), unit suffixes (`px`, `%`), and log timestamps.
* **Restrained Amber Gold (`#D4A72C`)**: Strictly rationed for micro-signals in `轻工业` mode—1px top accent hairline, active switch indicator, and primary button left tick. Never applied to large backgrounds. Replaced by Neutral Silver (`#8F8F8F`) in `纯净暗灰` mode.
* **Muted Emerald (`#4EA86D`)**: 6px Photoshop host connected LED dot and `ΔE` color convergence badge.
* **Muted Crimson (`#D95C5C`)**: Compact error feedback banner and validation alerts.

## 3. Typography Rules
* **Technical Display (`Saira`, bundled locally at `./fonts/Saira-latin.woff2`)**: Used in `轻工业` mode for the `TUYANG NEXT` wordmark (`13px`, weight `600`, tracking `0.06em`) and compact card indices (`01`, `02`, `03`, `11px`, weight `600`, tracking `0.08em`).
* **UI Sans (`Segoe UI` / `PingFang SC` / `Microsoft YaHei`)**: Crisp bilingual Chinese/English labels (`11px–12px`, line-height `15px–16px`, weight `400–600`).
* **Tabular Monospace (`JetBrains Mono` / `Cascadia Mono` / `Consolas`)**: Mandatory `font-variant-numeric: tabular-nums` for pixel dimensions, bit depth (`16-bit`), padding percentages (`20%`), feather radius (`12 px`), `ΔE` convergence metrics, and diagnostic log lines (`10px–11px`).

## 4. Component Stylings
* **Buttons**: Flat with `2px` sharp technical corners (`rounded-[2px]`), `1px` hairline border (`#383838`, hover `#4E4E4E`), compact height (`30px–34px`). Primary commit action uses high-contrast neutral `#E8E8E8` surface with `#1E1E1E` text and a `2px` left amber tick in industrial mode (pure neutral border in pure-dark mode).
* **Cards / Containers**: Completely flat—zero drop shadows, zero glows, zero backdrop blurs. `#262626` background, `1px solid #383838` border, `2px` corner radius, `10px–12px` internal padding, and optional subtle `5px` corner bracket ticks in industrial mode.
* **Inputs / Sliders / Toggles**: `#1E1E1E` or `#303030` fills with `1px solid #383838` borders, native `<input type="range">` styled via `accent-color` (high contrast ≥ 3:1) and `color-scheme: dark`, toggle switches keeping neutral `#303030` tracks with crisp `#D4A72C` (industrial) or `#A8A8A8` (pure-dark) active state.
* **Segmented Controls**: `#1E1E1E` recessed track (`1px solid #383838`), active segment elevated to `#303030` with `#E8E8E8` text.

## 5. Layout Principles
* **Fixed Narrow Column (`320px–360px`)**: Single vertical scrolling column (`10px` outer padding, `8px` vertical gap between module cards), strictly zero horizontal overflow, zero nested scroll containers inside cards.
* **2-Column Micro-Grid**: Paired simulation sliders and side-by-side action buttons use `grid-cols-2` with `6px–8px` gutters to maximize information density without truncation.
* **Visual Verification Viewport**: Dark `#161616` neutral image frame with SVG overlay separating original `selectionBounds` (crisp dashed boundary) from outer `paddedBounds` (solid hairline frame).
