# Build-a-River — Design Document
### GEO 120 Earth Systems | Tonbara Fiebai

## Project Overview
An educational web-based game that models river system formation.
Players interact with terrain to observe erosion, meandering, sediment
transport, and delta formation in real time.

## Academic Context
- Course: GEO 120 Earth Systems, Calvin University
- Purpose: Illustrate river system processes for class display and GitHub
- Citation style: Chicago Author-Date

## Scientific Concepts to Model (from Information Outline)

### 1. What is a River System?
- Rivers adjust geometry in response to discharge and sediment load
  (Heitmuller, Greene, and Gordon 2010)
- Channel adjustment occurs in slope, planform, and cross-section
- Climate and human structures control downstream flow

### 2. Erosion and Deposition
- Higher discharge increases erosive power (Williams et al. 2016)
- Erosion and deposition vary across space and time
- Braided channels form when sediment supply is high relative to discharge

### 3. Meandering
- Meanders develop through outer bank erosion and inner bank deposition
  (Hooke 2023)
- Meander behavior is variable — not simply controlled by discharge alone
- Cut-offs form when a meander neck narrows and the river breaks through

### 4. Sediment Transport
- Suspended load: fine particles carried in water column (Czuba et al. 2011)
- Bedload: coarser particles rolling along riverbed
- Steeper rivers transport coarser sediment
- Most sediment moves during floods

### 5. Delta Formation
- Deltas form where rivers lose energy and deposit sediment
  (Seybold, Andrade, and Herrmann 2007)
- River splits into distributary channels
- Three types: river-dominated, wave-dominated, tide-dominated

### 6. Human Impacts
- Dams regulate flow and reduce sediment delivery (Czuba et al. 2011)
- Channelization redirects sediment offshore
- Climate change alters flood timing and sediment delivery

## Sources
1. Hooke, Janet. 2023. "Morphodynamics of Active Meandering Rivers
   Reviewed in a Hierarchy of Spatial and Temporal Scales."
   Geomorphology 439: 108825. DOI: 10.1016/j.geomorph.2023.108825.

2. Williams, R. D., R. Measures, D. M. Hicks, and J. Brasington. 2016.
   "Assessment of a Numerical Model to Reproduce Event-Scale Erosion
   and Deposition Distributions in a Braided River."
   Water Resources Research 52 (8): 6621–42.

3. Seybold, H., J. S. Andrade, and H. J. Herrmann. 2007.
   "Modeling River Delta Formation."
   Proceedings of the National Academy of Sciences 104 (43): 16804–9.

4. Heitmuller, Franklin T., Lauren E. Greene, and John D. Gordon. 2010.
   An Overview of Historical Channel Adjustment and Selected Hydraulic
   Values in the Lower Sabine and Lower Brazos River Basins.
   USGS Fact Sheet 2010-3005.

5. Czuba, Jonathan A., et al. 2011.
   Sediment Load from Major Rivers into Puget Sound.
   USGS Fact Sheet 2011-3083.

## Game Mechanics
- **Terrain tools**: paint hills, flatten land, set ocean
- **Structures**: place/remove dams
- **Simulation**: rainfall triggers water flow, erosion, sediment
  transport, and delta formation
- **Labels**: educational annotations appear on the map as features form

## File Structure
```
build-a-river/
├── index.html       # Game UI and canvas
├── style.css        # Dark-themed styles
├── game.js          # Simulation engine
├── DESIGN_DOC.md    # This file
└── README.md        # GitHub description
```

## Tech Stack
- Vanilla HTML / CSS / JavaScript
- Canvas API for rendering
- No frameworks, no dependencies
- Deployable via GitHub Pages

## Current State
- Grid-based terrain editor (120x80 cells, larger grid for complexity)
- Water flow simulation using elevation gradients (pipe flow model)
- Erosion and sediment deposition
- Dam placement (blocks water, raises elevation visually)
- Educational labels (meander, delta, erosion, deposition)
- Three.js 3D renderer for proper perspective and relief visualization
- Rain particle system with falling animations
- Speed control slider (1x-10x)
- Light/bright color scheme (white, green, orange) instead of dark theme

## Implementation Iterations & Decisions

### Iteration 1: Canvas 2D → Three.js 3D (Initial Revision)
**Problem**: Original 2D aerial view was too abstract and flat for educational purposes
**Solution**: Migrated to Three.js with 3D perspective, dynamic lighting, and height-mapped terrain
**Changes**:
- Replaced Canvas 2D with WebGL 3D renderer
- Added directional lighting with shadows for elevation relief
- Proper camera with orbit controls (right-click drag to rotate, scroll to zoom)
- Terrain becomes actual 3D mesh that deforms in real-time

### Iteration 2: Color Scheme Update (Dark → Light)
**Problem**: "Feels like AI did all this" - dark blue theme was generic and uninviting
**Solution**: Switched to light, natural color palette
**Changes**:
- Background: #ecf0f1 (light gray) instead of dark
- Terrain colors: Dark greens (#30-7C-30), browns (#6E-7E-46), grays
- UI: White (#fff) with green (#27ae60) accents and orange highlights
- Water: Darker blue (#2194d6) that's more visible
- Dams: Very dark blue-gray (#28-28-32) to stand out as structures

### Iteration 3: Visual Clarity Issues
**Problem**: Colors changing weirdly after rain; ocean not visually filling; erosion looked like "surface dissolution"
**Root Causes**:
1. Terrain color was being driven by water values, making land look wrong
2. No separate visual representation of water level
3. Erosion rates too aggressive (0.0025 per tick)
4. Water and terrain visualization were conflated

**Fixes Applied**:
- Reduced erosion coefficient: 0.0025 → 0.001
- Reduced sediment transport: 0.22 → 0.18
- Reduced deposition rate: 0.022 → 0.018
- Dams now render as raised structures (+3 elevation) with distinct color
- Separated water color logic from terrain color logic

### Iteration 4: Complete Rebuild - Water Visualization & Physics (Current)
**Problems Identified**:
1. Water had no visual representation - accumulation wasn't visible
2. Terrain color was being driven by water values, making land look unnatural
3. Zoom was limited and unintuitive (camera distance too constrained)
4. Ocean wasn't filling up visually with rain
5. Erosion was too aggressive, looked like surface "dissolution"
6. Physics didn't make intuitive sense
7. Dam placement wasn't clearly visible

**Root Causes**:
- Single mesh for terrain meant color had to encode water + elevation
- No separate water visualization layer
- Camera zoom limited to 150-200 units
- Erosion coefficients too high relative to water flow rates
- Water mesh position not updating with terrain changes

**Solutions Implemented**:
- **Dual-mesh architecture**: Separate terrain mesh (elevation only) + water mesh (visual water level)
- **Stable terrain colors**: Colors depend only on elevation and dam status, NOT water
- **Visual water layer**: Semi-transparent blue mesh that rises above terrain proportionally to water amount
- **Extended zoom range**: 50-400 units (8x range) for true overview to close-up
- **Reduced parameters**:
  - Rain rate: 0.010 → 0.008 (slower accumulation, more visible)
  - Erosion: 0.0025 → 0.0006 (50x reduction - gentle carving)
  - Transport: 0.22 → 0.15 (slower sediment movement)
  - Deposition: 0.022 → 0.015 (slower delta building)
- **Better dam rendering**: Dams now clearly raise (+2.5 elevation) and have very dark color (#1E1E28)
- **Clearer ocean dynamics**: Water dissipates in ocean (0.6x per tick) instead of accumulating
- **Delta building**: Slow but visible sediment accumulation in ocean areas

**Key Design Change - Physics Model**:
- Old: Water affected terrain vertically (looked like melting)
- New: Water flows horizontally based on surface gradient, erodes gradually, builds deltas gradually
- Separated concerns: terrain height ≠ water height visually

**Visible Improvements**:
✅ Ocean clearly receives and holds water (visible filling)
✅ Terrain stays dark green/brown regardless of water flow
✅ River channels visible as cuts in terrain
✅ Delta orange deposits accumulate realistically
✅ Dams stand out as dark raised barriers
✅ Can zoom from 8x overview to tight view (50-400 unit range)
✅ Rain falls visibly and accumulates noticeably
✅ Flood mode shows much faster rain (4x fall rate vs 2x normal)

## Planned Improvements
- Improved water level visualization (semi-transparent surface showing depth)
- Better ocean dynamics (clear visual filling as rain accumulates)
- Improved meander detection and oxbow lake formation
- Better delta fan rendering with multiple channels
- Flood mode (sudden high discharge event) - more visible
- Enhanced zoom and pan controls
- Mobile touch support refinement
- Info panel explaining each feature as it forms
- Undo/redo for terrain editing

