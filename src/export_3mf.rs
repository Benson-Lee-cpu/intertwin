use crate::error::StudioError;
use crate::types::{SolidMesh, X2D_MAX_X_MM, X2D_MAX_Y_MM};
use std::fmt::Write as _;

/// Packages Color A (odd layers / T0) and Color B (even layers / T1) into a Bambu Studio /
/// OrcaSlicer dual-extruder `.3mf` archive (ZIP STORE + IEEE CRC-32) with:
/// - Combined geometry normalized to `z_min = 0.0` and XY centered on the X2D bed `(128, 128)`.
/// - `Metadata/model_settings.config` assigning `extruder=1` to Color A and `extruder=2` to Color B.
pub fn export_dual_color_3mf(
    solid_a: &SolidMesh,
    solid_b: &SolidMesh,
    color_a_hex: &str,
    color_b_hex: &str,
) -> Result<Vec<u8>, StudioError> {
    let has_a = !solid_a.indices.is_empty();
    let has_b = !solid_b.indices.is_empty();
    if !has_a && !has_b {
        return Err(StudioError::NoMeshLoaded);
    }

    let offset = compute_bed_normalization_offset(solid_a, solid_b);
    let model_xml = build_3dmodel_xml(solid_a, solid_b, color_a_hex, color_b_hex, offset);
    let model_settings = build_model_settings_config(has_a, has_b);
    let content_types = r#"<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
  <Default Extension="config" ContentType="text/xml"/>
</Types>
"#;
    let rels = r#"<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>
"#;

    let files: [(&str, &[u8]); 4] = [
        ("[Content_Types].xml", content_types.as_bytes()),
        ("_rels/.rels", rels.as_bytes()),
        ("3D/3dmodel.model", model_xml.as_bytes()),
        ("Metadata/model_settings.config", model_settings.as_bytes()),
    ];

    Ok(build_zip_store(&files))
}

/// Computes `[dx, dy, dz]` that places the combined dual-color assembly flat on the bed (`z_min = 0`)
/// and centered on the Bambu Lab X2D build plate (`128, 128`) while preserving exact part alignment.
fn compute_bed_normalization_offset(solid_a: &SolidMesh, solid_b: &SolidMesh) -> [f32; 3] {
    let (mut min_x, mut max_x) = (f32::INFINITY, f32::NEG_INFINITY);
    let (mut min_y, mut max_y) = (f32::INFINITY, f32::NEG_INFINITY);
    let mut min_z = f32::INFINITY;

    for mesh in [solid_a, solid_b] {
        if mesh.indices.is_empty() {
            continue;
        }
        for v in mesh.positions.chunks_exact(3) {
            min_x = min_x.min(v[0]);
            max_x = max_x.max(v[0]);
            min_y = min_y.min(v[1]);
            max_y = max_y.max(v[1]);
            min_z = min_z.min(v[2]);
        }
    }

    if !min_x.is_finite() || !min_y.is_finite() || !min_z.is_finite() {
        return [0.0, 0.0, 0.0];
    }

    let bed_cx = 0.5 * X2D_MAX_X_MM;
    let bed_cy = 0.5 * X2D_MAX_Y_MM;
    let dx = bed_cx - 0.5 * (min_x + max_x);
    let dy = bed_cy - 0.5 * (min_y + max_y);
    let dz = -min_z;
    [dx, dy, dz]
}

/// Generates Bambu Studio / OrcaSlicer `Metadata/model_settings.config` mapping
/// part `1` (`Color_A_Odd`) to `extruder=1` and part `2` (`Color_B_Even`) to `extruder=2`.
fn build_model_settings_config(has_a: bool, has_b: bool) -> String {
    let root_extruder = if has_a { 1 } else { 2 };
    let mut xml = String::with_capacity(768);
    let _ = writeln!(
        xml,
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
         <config>\n\
         \x20\x20<object id=\"3\">\n\
         \x20\x20\x20\x20<metadata key=\"name\" value=\"Halftone_Sculpt_DualColor\"/>\n\
         \x20\x20\x20\x20<metadata key=\"extruder\" value=\"{root_extruder}\"/>"
    );
    if has_a {
        xml.push_str(
            "    <part id=\"1\" subtype=\"normal_part\">\n\
             \x20\x20\x20\x20\x20\x20<metadata key=\"name\" value=\"Color_A_Odd\"/>\n\
             \x20\x20\x20\x20\x20\x20<metadata key=\"extruder\" value=\"1\"/>\n\
             \x20\x20\x20\x20\x20\x20<metadata key=\"matrix\" value=\"1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1\"/>\n\
             \x20\x20\x20\x20</part>\n",
        );
    }
    if has_b {
        xml.push_str(
            "    <part id=\"2\" subtype=\"normal_part\">\n\
             \x20\x20\x20\x20\x20\x20<metadata key=\"name\" value=\"Color_B_Even\"/>\n\
             \x20\x20\x20\x20\x20\x20<metadata key=\"extruder\" value=\"2\"/>\n\
             \x20\x20\x20\x20\x20\x20<metadata key=\"matrix\" value=\"1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1\"/>\n\
             \x20\x20\x20\x20</part>\n",
        );
    }
    xml.push_str(
        "  </object>\n\
         \x20\x20<plate>\n\
         \x20\x20\x20\x20<metadata key=\"plater_id\" value=\"1\"/>\n\
         \x20\x20\x20\x20<metadata key=\"plater_name\" value=\"\"/>\n\
         \x20\x20\x20\x20<metadata key=\"locked\" value=\"false\"/>\n\
         \x20\x20\x20\x20<model_instance>\n\
         \x20\x20\x20\x20\x20\x20<metadata key=\"object_id\" value=\"3\"/>\n\
         \x20\x20\x20\x20\x20\x20<metadata key=\"instance_id\" value=\"0\"/>\n\
         \x20\x20\x20\x20\x20\x20<metadata key=\"identify_id\" value=\"1\"/>\n\
         \x20\x20\x20\x20</model_instance>\n\
         \x20\x20</plate>\n\
         </config>\n",
    );
    xml
}

fn sanitize_hex_rgba(hex: &str, fallback: &str) -> String {
    let trimmed = hex.trim().trim_start_matches('#');
    if trimmed.len() == 6 && trimmed.chars().all(|c| c.is_ascii_hexdigit()) {
        format!("#{}FF", trimmed.to_ascii_uppercase())
    } else if trimmed.len() == 8 && trimmed.chars().all(|c| c.is_ascii_hexdigit()) {
        format!("#{}", trimmed.to_ascii_uppercase())
    } else {
        fallback.to_string()
    }
}

fn build_3dmodel_xml(
    solid_a: &SolidMesh,
    solid_b: &SolidMesh,
    color_a_hex: &str,
    color_b_hex: &str,
    offset: [f32; 3],
) -> String {
    let col_a = sanitize_hex_rgba(color_a_hex, "#F0E4D0FF");
    let col_b = sanitize_hex_rgba(color_b_hex, "#243447FF");

    let est_verts = (solid_a.positions.len() + solid_b.positions.len()) / 3;
    let est_tris = (solid_a.indices.len() + solid_b.indices.len()) / 3;
    let mut xml = String::with_capacity(2048 + est_verts * 38 + est_tris * 32);

    xml.push_str(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
         <model unit=\"millimeter\" xml:lang=\"en-US\" \
         xmlns=\"http://schemas.microsoft.com/3dmanufacturing/core/2015/02\" \
         xmlns:BambuStudio=\"http://schemas.bambulab.com/package/2021\">\n\
         \x20\x20<metadata name=\"Application\">Halftone Sculpt Studio</metadata>\n\
         \x20\x20<metadata name=\"BambuStudio:3mfVersion\">1</metadata>\n\
         \x20\x20<resources>\n",
    );

    let _ = writeln!(
        xml,
        "    <basematerials id=\"10\">\n\
         \x20\x20\x20\x20\x20\x20<base name=\"Color_A_Odd\" displaycolor=\"{col_a}\"/>\n\
         \x20\x20\x20\x20\x20\x20<base name=\"Color_B_Even\" displaycolor=\"{col_b}\"/>\n\
         \x20\x20\x20\x20</basematerials>"
    );

    let has_a = !solid_a.indices.is_empty();
    let has_b = !solid_b.indices.is_empty();

    if has_a {
        write_mesh_object(&mut xml, 1, "Color_A_Odd", 0, solid_a, offset);
    }
    if has_b {
        write_mesh_object(&mut xml, 2, "Color_B_Even", 1, solid_b, offset);
    }

    // Group both parts inside a single multi-part assembly so Bambu Studio aligns them automatically.
    xml.push_str(
        "    <object id=\"3\" name=\"Halftone_Sculpt_DualColor\" type=\"model\">\n\
         \x20\x20\x20\x20\x20\x20<components>\n",
    );
    if has_a {
        xml.push_str("        <component objectid=\"1\"/>\n");
    }
    if has_b {
        xml.push_str("        <component objectid=\"2\"/>\n");
    }
    xml.push_str(
        "      </components>\n\
         \x20\x20\x20\x20</object>\n\
         \x20\x20</resources>\n\
         \x20\x20<build>\n\
         \x20\x20\x20\x20<item objectid=\"3\"/>\n\
         \x20\x20</build>\n\
         </model>\n",
    );

    xml
}

fn write_mesh_object(
    xml: &mut String,
    id: u32,
    name: &str,
    pindex: u32,
    mesh: &SolidMesh,
    offset: [f32; 3],
) {
    let _ = writeln!(
        xml,
        "    <object id=\"{id}\" name=\"{name}\" type=\"model\" pid=\"10\" pindex=\"{pindex}\">\n\
         \x20\x20\x20\x20\x20\x20<mesh>\n\
         \x20\x20\x20\x20\x20\x20\x20\x20<vertices>"
    );

    for v in mesh.positions.chunks_exact(3) {
        let x = v[0] + offset[0];
        let y = v[1] + offset[1];
        let z = (v[2] + offset[2]).max(0.0);
        let _ = writeln!(
            xml,
            "          <vertex x=\"{x:.4}\" y=\"{y:.4}\" z=\"{z:.4}\"/>"
        );
    }

    xml.push_str("        </vertices>\n        <triangles>\n");
    for tri in mesh.indices.chunks_exact(3) {
        let _ = writeln!(
            xml,
            "          <triangle v1=\"{}\" v2=\"{}\" v3=\"{}\"/>",
            tri[0], tri[1], tri[2]
        );
    }

    xml.push_str("        </triangles>\n      </mesh>\n    </object>\n");
}

/// Pure-Rust ZIP archive writer (Method 0 = STORE) with standard IEEE 802.3 CRC-32.
fn build_zip_store(entries: &[(&str, &[u8])]) -> Vec<u8> {
    let total_payload: usize = entries.iter().map(|(_, data)| data.len()).sum();
    let mut out = Vec::with_capacity(total_payload + entries.len() * 128 + 64);
    let mut central_dir = Vec::with_capacity(entries.len() * 96);

    for &(name, data) in entries {
        let name_bytes = name.as_bytes();
        let crc = crc32_ieee(data);
        let size = data.len() as u32;
        let local_offset = out.len() as u32;

        // Local file header (30 bytes + filename)
        out.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes()); // version needed (2.0)
        out.extend_from_slice(&0u16.to_le_bytes()); // general purpose flags
        out.extend_from_slice(&0u16.to_le_bytes()); // compression method: 0 (STORE)
        out.extend_from_slice(&0u16.to_le_bytes()); // mod time
        out.extend_from_slice(&0u16.to_le_bytes()); // mod date
        out.extend_from_slice(&crc.to_le_bytes());
        out.extend_from_slice(&size.to_le_bytes());
        out.extend_from_slice(&size.to_le_bytes());
        out.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes()); // extra len
        out.extend_from_slice(name_bytes);
        out.extend_from_slice(data);

        // Central directory header (46 bytes + filename)
        central_dir.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        central_dir.extend_from_slice(&20u16.to_le_bytes()); // version made by
        central_dir.extend_from_slice(&20u16.to_le_bytes()); // version needed
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // flags
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // method: STORE
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // mod time
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // mod date
        central_dir.extend_from_slice(&crc.to_le_bytes());
        central_dir.extend_from_slice(&size.to_le_bytes());
        central_dir.extend_from_slice(&size.to_le_bytes());
        central_dir.extend_from_slice(&(name_bytes.len() as u16).to_le_bytes());
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // extra len
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // comment len
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // disk number
        central_dir.extend_from_slice(&0u16.to_le_bytes()); // internal attrs
        central_dir.extend_from_slice(&0u32.to_le_bytes()); // external attrs
        central_dir.extend_from_slice(&local_offset.to_le_bytes());
        central_dir.extend_from_slice(name_bytes);
    }

    let cd_offset = out.len() as u32;
    let cd_size = central_dir.len() as u32;
    out.extend_from_slice(&central_dir);

    // End of central directory record (22 bytes)
    let count = entries.len() as u16;
    out.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes()); // disk number
    out.extend_from_slice(&0u16.to_le_bytes()); // start disk
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&cd_size.to_le_bytes());
    out.extend_from_slice(&cd_offset.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes()); // comment len

    out
}

fn crc32_ieee(data: &[u8]) -> u32 {
    let mut crc = 0xFFFF_FFFFu32;
    for &byte in data {
        crc ^= u32::from(byte);
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xEDB8_8320u32 & mask);
        }
    }
    !crc
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slicer::slice_mesh_horizontal;
    use crate::solidify::solidify_for_3mf;
    use crate::vessel::build_vessel_mesh;

    #[test]
    fn crc32_matches_standard_check_value() {
        assert_eq!(crc32_ieee(b"123456789"), 0xCBF4_3926);
    }

    #[test]
    fn exports_valid_dual_part_3mf_zip_archive() {
        let profile = [30.0, 0.0, 30.0, 4.0];
        let mesh = build_vessel_mesh(&profile, 24, 4).expect("valid cylinder");
        let layers = slice_mesh_horizontal(&mesh, 1.0, 5.0, 0.4).expect("slice ok");
        let solid_a = solidify_for_3mf(&layers, 1.0, 1.2, true, 0.2);
        let solid_b = solidify_for_3mf(&layers, 1.0, 1.2, false, 0.2);

        let bytes = export_dual_color_3mf(&solid_a, &solid_b, "#f0e4d0", "#243447")
            .expect("3mf export succeeds");

        // Verify ZIP local header magic & End-of-Central-Directory magic
        assert_eq!(&bytes[0..4], b"PK\x03\x04");
        assert_eq!(&bytes[bytes.len() - 22..bytes.len() - 18], b"PK\x05\x06");

        let archive_text = String::from_utf8_lossy(&bytes);
        assert!(archive_text.contains("[Content_Types].xml"));
        assert!(archive_text.contains("3D/3dmodel.model"));
        assert!(archive_text.contains("Metadata/model_settings.config"));
        assert!(archive_text.contains("BambuStudio:3mfVersion"));
        assert!(archive_text.contains("name=\"Color_A_Odd\""));
        assert!(archive_text.contains("name=\"Color_B_Even\""));
        assert!(archive_text.contains("<component objectid=\"1\"/>"));
        assert!(archive_text.contains("<component objectid=\"2\"/>"));
        assert!(archive_text.contains("<part id=\"1\" subtype=\"normal_part\">"));
        assert!(archive_text.contains("<metadata key=\"extruder\" value=\"1\"/>"));
        assert!(archive_text.contains("<part id=\"2\" subtype=\"normal_part\">"));
        assert!(archive_text.contains("<metadata key=\"extruder\" value=\"2\"/>"));
    }

    #[test]
    fn normalizes_negative_z_and_centers_xy_on_x2d_bed() {
        let solid_a = SolidMesh {
            positions: vec![
                -20.0, -10.0, -0.05,
                20.0, -10.0, -0.05,
                0.0, 30.0, 1.0,
            ],
            normals: vec![0.0; 9],
            indices: vec![0, 1, 2],
            optical_thickness: vec![1.2; 3],
            ..SolidMesh::default()
        };
        let solid_b = SolidMesh {
            positions: vec![
                -20.0, -10.0, 1.0,
                20.0, -10.0, 1.0,
                0.0, 30.0, 2.05,
            ],
            normals: vec![0.0; 9],
            indices: vec![0, 1, 2],
            optical_thickness: vec![1.2; 3],
            ..SolidMesh::default()
        };

        let bytes = export_dual_color_3mf(&solid_a, &solid_b, "#f0e4d0", "#243447")
            .expect("3mf export succeeds");
        let text = String::from_utf8_lossy(&bytes);

        let (mut min_x, mut max_x) = (f32::INFINITY, f32::NEG_INFINITY);
        let (mut min_y, mut max_y) = (f32::INFINITY, f32::NEG_INFINITY);
        let (mut min_z, mut max_z) = (f32::INFINITY, f32::NEG_INFINITY);
        let mut count = 0usize;

        for line in text.lines() {
            if let Some(rest) = line.trim().strip_prefix("<vertex ") {
                let parse_attr = |key: &str| -> f32 {
                    let start = rest.find(key).expect("attr present") + key.len();
                    let tail = &rest[start..];
                    let end = tail.find('"').expect("closing quote");
                    tail[..end].parse::<f32>().expect("valid float")
                };
                let x = parse_attr("x=\"");
                let y = parse_attr("y=\"");
                let z = parse_attr("z=\"");
                min_x = min_x.min(x);
                max_x = max_x.max(x);
                min_y = min_y.min(y);
                max_y = max_y.max(y);
                min_z = min_z.min(z);
                max_z = max_z.max(z);
                count += 1;
            }
        }

        assert_eq!(count, 6);
        assert!(min_z >= 0.0 && min_z < 1e-3, "expected min_z == 0, got {min_z}");
        assert!((max_z - 2.10).abs() < 1e-3, "expected preserved total height 2.10, got {max_z}");
        let cx = 0.5 * (min_x + max_x);
        let cy = 0.5 * (min_y + max_y);
        assert!((cx - 128.0).abs() < 1e-2, "expected X centered at 128.0, got {cx}");
        assert!((cy - 128.0).abs() < 1e-2, "expected Y centered at 128.0, got {cy}");
    }
}
