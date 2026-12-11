use serde::{Deserialize, Serialize};

/// Bambu Lab X2D empirical kinematics & print-time calibration parameters.
///
/// Defaults match the baseline `GCodeProcessor`-inspired X2D model. After collecting
/// 20–30 real prints in `docs/x2d_calibration_log.csv`, fitted constants can be updated
/// here or injected at runtime via `StudioEngine::set_calibration_profile`.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct TimeCalibration {
    /// Filament diameter in mm (standard 1.75 mm).
    pub filament_diameter_mm: f32,
    /// Fallback outer-wall acceleration in mm/s² when no quality preset overrides it.
    pub default_print_accel_mm_s2: f32,
    /// Non-extruding rapid travel acceleration in mm/s².
    pub travel_accel_mm_s2: f32,
    /// Cornering junction velocity limit `v_j` in mm/s (`2 * v * sin(alpha/2) <= v_j`).
    pub junction_speed_mm_s: f32,
    /// Fixed print preparation overhead in seconds (heating, homing, ABL, purge).
    pub prep_time_sec: f32,
    /// Average Bambu Lab X2D dual-nozzle `T0 <-> T1` swap duration in seconds.
    pub toolchange_time_sec: f32,
    /// Retract + Z-hop + unretract overhead per travel jump in seconds.
    pub retract_time_sec: f32,
    /// Segment flow multiplier threshold treated as an overhang/weave crest for slowdown.
    pub overhang_flow_thresh: f32,
    /// Global empirical scale factor applied to active extrusion + toolchange time (`1.0` = unscaled).
    pub time_scale_factor: f32,
}

impl Default for TimeCalibration {
    fn default() -> Self {
        Self {
            filament_diameter_mm: 1.75,
            default_print_accel_mm_s2: 5000.0,
            travel_accel_mm_s2: 10000.0,
            junction_speed_mm_s: 8.0,
            prep_time_sec: 360.0,
            toolchange_time_sec: 12.0,
            retract_time_sec: 0.8,
            overhang_flow_thresh: 1.20,
            time_scale_factor: 1.0,
        }
    }
}

impl TimeCalibration {
    /// Clamps every field into physically valid, finite bounds.
    pub fn sanitized(&self) -> Self {
        let d = Self::default();
        let clean = |v: f32, lo: f32, hi: f32, fallback: f32| {
            if v.is_finite() {
                v.clamp(lo, hi)
            } else {
                fallback
            }
        };
        Self {
            filament_diameter_mm: clean(self.filament_diameter_mm, 1.0, 3.0, d.filament_diameter_mm),
            default_print_accel_mm_s2: clean(
                self.default_print_accel_mm_s2,
                500.0,
                20_000.0,
                d.default_print_accel_mm_s2,
            ),
            travel_accel_mm_s2: clean(
                self.travel_accel_mm_s2,
                1000.0,
                30_000.0,
                d.travel_accel_mm_s2,
            ),
            junction_speed_mm_s: clean(self.junction_speed_mm_s, 1.0, 40.0, d.junction_speed_mm_s),
            prep_time_sec: clean(self.prep_time_sec, 0.0, 1800.0, d.prep_time_sec),
            toolchange_time_sec: clean(self.toolchange_time_sec, 0.0, 180.0, d.toolchange_time_sec),
            retract_time_sec: clean(self.retract_time_sec, 0.0, 10.0, d.retract_time_sec),
            overhang_flow_thresh: clean(self.overhang_flow_thresh, 1.0, 3.0, d.overhang_flow_thresh),
            time_scale_factor: clean(self.time_scale_factor, 0.5, 2.0, d.time_scale_factor),
        }
    }
}

/// Prime-tower-free dual-nozzle swap stabilization defaults.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct ToolchangeCalibration {
    /// Default inward-to-seam internal prime tail length in mm.
    pub internal_prime_tail_mm: f32,
    /// Default outer-wall slowdown distance after each toolchange in mm.
    pub post_swap_slowdown_mm: f32,
    /// Speed multiplier applied during `post_swap_slowdown_mm`.
    pub post_swap_speed_mult: f32,
    /// Minimum radial clearance from vessel center axis before shortening/omitting prime tail.
    pub min_prime_tail_radius_clearance_mm: f32,
}

impl Default for ToolchangeCalibration {
    fn default() -> Self {
        Self {
            internal_prime_tail_mm: 6.0,
            post_swap_slowdown_mm: 8.0,
            post_swap_speed_mult: 0.60,
            min_prime_tail_radius_clearance_mm: 4.0,
        }
    }
}

impl ToolchangeCalibration {
    pub fn sanitized(&self) -> Self {
        let d = Self::default();
        let clean = |v: f32, lo: f32, hi: f32, fallback: f32| {
            if v.is_finite() {
                v.clamp(lo, hi)
            } else {
                fallback
            }
        };
        Self {
            internal_prime_tail_mm: clean(
                self.internal_prime_tail_mm,
                0.0,
                12.0,
                d.internal_prime_tail_mm,
            ),
            post_swap_slowdown_mm: clean(
                self.post_swap_slowdown_mm,
                0.0,
                15.0,
                d.post_swap_slowdown_mm,
            ),
            post_swap_speed_mult: clean(
                self.post_swap_speed_mult,
                0.3,
                1.0,
                d.post_swap_speed_mult,
            ),
            min_prime_tail_radius_clearance_mm: clean(
                self.min_prime_tail_radius_clearance_mm,
                1.0,
                15.0,
                d.min_prime_tail_radius_clearance_mm,
            ),
        }
    }
}

/// Per-material Beer-Lambert absorption multipliers (`1.0` = neutral baseline).
/// Increase for opaque filled filaments (e.g. CF / Wood), decrease for clear PETG.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct MaterialOpticalMultipliers {
    pub pla_basic: f32,
    pub petg_translucent: f32,
    pub matte_pla: f32,
    pub silk_pla: f32,
    pub translucent_petg: f32,
    pub pla_wood: f32,
    pub pla_cf: f32,
    pub pa6_cf: f32,
}

impl Default for MaterialOpticalMultipliers {
    fn default() -> Self {
        Self {
            pla_basic: 1.0,
            petg_translucent: 1.0,
            matte_pla: 1.0,
            silk_pla: 1.0,
            translucent_petg: 1.0,
            pla_wood: 1.0,
            pla_cf: 1.0,
            pa6_cf: 1.0,
        }
    }
}

impl MaterialOpticalMultipliers {
    pub fn multiplier_for(&self, material_key: &str) -> f32 {
        match material_key.trim().to_ascii_lowercase().as_str() {
            "pla_basic" | "basic_pla" => self.pla_basic,
            "petg_translucent" => {
                if (self.petg_translucent - 1.0).abs() > 1e-6 {
                    self.petg_translucent
                } else {
                    self.translucent_petg
                }
            }
            "translucent_petg" | "petg" => {
                if (self.translucent_petg - 1.0).abs() > 1e-6 {
                    self.translucent_petg
                } else {
                    self.petg_translucent
                }
            }
            "matte_pla" | "pla" => self.matte_pla,
            "silk_pla" => self.silk_pla,
            "pla_wood" | "wood_pla" => self.pla_wood,
            "pla_cf" => self.pla_cf,
            "pa6_cf" | "pa_cf" => self.pa6_cf,
            _ => 1.0,
        }
    }

    pub fn sanitized(&self) -> Self {
        let clean = |v: f32| if v.is_finite() { v.clamp(0.2, 4.0) } else { 1.0 };
        Self {
            pla_basic: clean(self.pla_basic),
            petg_translucent: clean(self.petg_translucent),
            matte_pla: clean(self.matte_pla),
            silk_pla: clean(self.silk_pla),
            translucent_petg: clean(self.translucent_petg),
            pla_wood: clean(self.pla_wood),
            pla_cf: clean(self.pla_cf),
            pa6_cf: clean(self.pa6_cf),
        }
    }
}

/// Beer-Lambert optical attenuation calibration for Lit Mode light-projection mapping.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct OpticalCalibration {
    /// Base absorption intercept before subtracting `trans * absorption_trans_slope`.
    pub absorption_base: f32,
    /// Translucency slider slope reducing absorption (`0.0..=1.0`).
    pub absorption_trans_slope: f32,
    /// Minimum absorption floor before scaling.
    pub absorption_min: f32,
    /// Global exponential absorption multiplier (`exp(-absorption * thickness_mm)`).
    pub absorption_scale: f32,
    /// Lower attenuation clamp for opaque thick walls.
    pub min_attenuation: f32,
    /// Upper attenuation clamp for thin translucent walls (open perforations stay `1.0`).
    pub max_attenuation: f32,
    /// Filament tint blend weight (`0.0` = neutral white light, `1.0` = full filament color).
    pub tint_mix: f32,
    /// Per-material empirical absorption multipliers.
    pub material_multipliers: MaterialOpticalMultipliers,
}

impl Default for OpticalCalibration {
    fn default() -> Self {
        Self {
            absorption_base: 1.05,
            absorption_trans_slope: 0.85,
            absorption_min: 0.15,
            absorption_scale: 1.35,
            min_attenuation: 0.02,
            max_attenuation: 0.94,
            tint_mix: 0.72,
            material_multipliers: MaterialOpticalMultipliers::default(),
        }
    }
}

impl OpticalCalibration {
    pub fn sanitized(&self) -> Self {
        let d = Self::default();
        let clean = |v: f32, lo: f32, hi: f32, fallback: f32| {
            if v.is_finite() {
                v.clamp(lo, hi)
            } else {
                fallback
            }
        };
        let min_att = clean(self.min_attenuation, 0.0, 0.5, d.min_attenuation);
        let max_att = clean(self.max_attenuation, min_att.max(0.1), 1.0, d.max_attenuation);
        Self {
            absorption_base: clean(self.absorption_base, 0.2, 3.0, d.absorption_base),
            absorption_trans_slope: clean(
                self.absorption_trans_slope,
                0.0,
                2.5,
                d.absorption_trans_slope,
            ),
            absorption_min: clean(self.absorption_min, 0.02, 1.5, d.absorption_min),
            absorption_scale: clean(self.absorption_scale, 0.2, 5.0, d.absorption_scale),
            min_attenuation: min_att,
            max_attenuation: max_att,
            tint_mix: clean(self.tint_mix, 0.0, 1.0, d.tint_mix),
            material_multipliers: self.material_multipliers.sanitized(),
        }
    }
}

/// Top-level calibratable empirical parameter profile for Halftone Sculpt Studio.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct CalibrationProfile {
    pub profile_name: String,
    pub time: TimeCalibration,
    pub toolchange: ToolchangeCalibration,
    pub optical: OpticalCalibration,
}

impl CalibrationProfile {
    pub fn x2d_default() -> Self {
        Self::default()
    }

    pub fn sanitized(&self) -> Self {
        let name = if self.profile_name.trim().is_empty() {
            Self::default().profile_name
        } else {
            self.profile_name.trim().to_string()
        };
        Self {
            profile_name: name,
            time: self.time.sanitized(),
            toolchange: self.toolchange.sanitized(),
            optical: self.optical.sanitized(),
        }
    }
}

impl Default for CalibrationProfile {
    fn default() -> Self {
        Self {
            profile_name: "Bambu Lab X2D Baseline".to_string(),
            time: TimeCalibration::default(),
            toolchange: ToolchangeCalibration::default(),
            optical: OpticalCalibration::default(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_calibration_matches_x2d_baseline() {
        let cal = CalibrationProfile::x2d_default();
        assert!((cal.time.junction_speed_mm_s - 8.0).abs() < 1e-6);
        assert!((cal.time.toolchange_time_sec - 12.0).abs() < 1e-6);
        assert!((cal.time.prep_time_sec - 360.0).abs() < 1e-6);
        assert!((cal.time.time_scale_factor - 1.0).abs() < 1e-6);
        assert!((cal.toolchange.internal_prime_tail_mm - 6.0).abs() < 1e-6);
        assert!((cal.optical.absorption_scale - 1.35).abs() < 1e-6);
        assert!((cal.optical.tint_mix - 0.72).abs() < 1e-6);
    }

    #[test]
    fn sanitization_clamps_out_of_range_and_non_finite_values() {
        let mut cal = CalibrationProfile::x2d_default();
        cal.profile_name = "   ".to_string();
        cal.time.junction_speed_mm_s = f32::NAN;
        cal.time.toolchange_time_sec = -50.0;
        cal.time.time_scale_factor = 9.0;
        cal.optical.absorption_scale = 0.0;
        cal.optical.material_multipliers.silk_pla = f32::INFINITY;

        let safe = cal.sanitized();
        assert_eq!(safe.profile_name, "Bambu Lab X2D Baseline");
        assert!((safe.time.junction_speed_mm_s - 8.0).abs() < 1e-6);
        assert!((safe.time.toolchange_time_sec - 0.0).abs() < 1e-6);
        assert!((safe.time.time_scale_factor - 2.0).abs() < 1e-6);
        assert!((safe.optical.absorption_scale - 0.2).abs() < 1e-6);
        assert!((safe.optical.material_multipliers.silk_pla - 1.0).abs() < 1e-6);
    }

    #[test]
    fn material_optical_multiplier_lookup_normalizes_keys() {
        let mults = MaterialOpticalMultipliers {
            translucent_petg: 0.65,
            pla_cf: 2.2,
            ..MaterialOpticalMultipliers::default()
        };
        assert!((mults.multiplier_for("Translucent_PETG") - 0.65).abs() < 1e-6);
        assert!((mults.multiplier_for("pla_cf") - 2.2).abs() < 1e-6);
        assert!((mults.multiplier_for("unknown_filament") - 1.0).abs() < 1e-6);
    }
}
