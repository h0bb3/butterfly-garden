// ===== Cloud field constants shared by the bake, the dome march, the shadow pass and the sky. =====
// The cumulus field is a baked, horizontally tiling volume that drifts rigidly with the high-altitude wind.
// Field frame: a = along that wind (it blows straight away from the sun's azimuth), b = across it, h = altitude.
// JS prepends:  const WD = vec2f(..)  unit wind direction in world xz
//               const SF = vec3f(..)  unit vector toward the sun in field coordinates (a, b, h)
const CL = 24000.0;        // horizontal period of the field (m)
const CH0 = 1400.0;        // bottom / top of the cumulus layer (m above the meadow)
const CH1 = 4200.0;
const CTH = CH1 - CH0;
// Shape volume (rg8, 256x256x32): r = (f - FLO) / FSPAN with f = metres inside (+) / outside (-) the un-eroded cloud
// surface (a distance near the surface), g = distance to the nearest cloudy voxel / DMAX (empty-space skipping).
const FLO = -120.0;
const FSPAN = 480.0;
const DMAX = 2400.0;
const EROS = 150.0;        // total depth the march-time detail noise can erode (m)
const RAMP = 12.0;         // density ramp behind the eroded surface (m)
const SIGMA = 0.05;        // extinction at full density (1/m)
const ODS = 0.01;          // light volume stores density integrals (m) scaled by this

// Depth of the detail erosion at a height fraction: none on the flat underside, full from just above the condensation level.
fn erosion(hn: f32) -> f32 { return EROS * saturate((hn - 0.033) * CTH / 110.0); }
fn toField(xz: vec2f) -> vec2f { return vec2f(dot(xz, WD), dot(xz, vec2f(-WD.y, WD.x))); }
// Density 0..1 from the eroded field value and the height fraction in the layer (thinner, softer toward the base).
fn densOf(fd: f32, hn: f32) -> f32 { let b = saturate(hn * 6.0); return saturate(fd / (RAMP * (2.5 - 1.5 * b))) * (0.35 + 0.65 * b); }
// Stand-in for the eroded density where the detail noise is not sampled (light bake).
fn densProxy(f: f32, hn: f32) -> f32 { return densOf(f - 0.55 * erosion(hn), hn); }
