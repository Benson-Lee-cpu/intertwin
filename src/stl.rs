use crate::error::StudioError;
use crate::types::{Triangle, TriangleMesh, Vec3};

/// Parses either a Binary or ASCII STL byte buffer and centers it on the X2D build plate.
pub fn parse_stl(bytes: &[u8]) -> Result<TriangleMesh, StudioError> {
    if bytes.len() < 15 {
        return Err(StudioError::StlParse(
            "file too short to be a valid STL".to_string(),
        ));
    }

    if is_binary_stl(bytes) {
        parse_binary_stl(bytes)
    } else {
        parse_ascii_stl(bytes)
    }
}

/// Binary STL has an 80-byte header, a 4-byte u32 triangle count, and 50 bytes per triangle.
fn is_binary_stl(bytes: &[u8]) -> bool {
    if bytes.len() < 84 {
        return false;
    }
    let tri_count = u32::from_le_bytes([bytes[80], bytes[81], bytes[82], bytes[83]]) as usize;
    let expected_len = 84usize.saturating_add(tri_count.saturating_mul(50));
    tri_count > 0 && bytes.len() == expected_len
}

fn read_f32_le(slice: &[u8], offset: usize) -> f32 {
    f32::from_le_bytes([
        slice[offset],
        slice[offset + 1],
        slice[offset + 2],
        slice[offset + 3],
    ])
}

fn parse_binary_stl(bytes: &[u8]) -> Result<TriangleMesh, StudioError> {
    let tri_count = u32::from_le_bytes([bytes[80], bytes[81], bytes[82], bytes[83]]) as usize;
    let mut triangles = Vec::with_capacity(tri_count);

    for i in 0..tri_count {
        let base = 84 + i * 50;
        // Skip 12-byte stored normal; read 3 vertices (each 12 bytes).
        let v0 = Vec3::new(
            read_f32_le(bytes, base + 12),
            read_f32_le(bytes, base + 16),
            read_f32_le(bytes, base + 20),
        );
        let v1 = Vec3::new(
            read_f32_le(bytes, base + 24),
            read_f32_le(bytes, base + 28),
            read_f32_le(bytes, base + 32),
        );
        let v2 = Vec3::new(
            read_f32_le(bytes, base + 36),
            read_f32_le(bytes, base + 40),
            read_f32_le(bytes, base + 44),
        );

        if [v0, v1, v2]
            .iter()
            .all(|v| v.x.is_finite() && v.y.is_finite() && v.z.is_finite())
        {
            triangles.push(Triangle { v0, v1, v2 });
        }
    }

    TriangleMesh::from_triangles_normalized(triangles)
        .ok_or_else(|| StudioError::StlParse("binary STL contained no valid triangles".to_string()))
}

fn parse_ascii_stl(bytes: &[u8]) -> Result<TriangleMesh, StudioError> {
    let text = std::str::from_utf8(bytes)
        .map_err(|_| StudioError::StlParse("file is neither valid binary nor UTF-8 ASCII STL".to_string()))?;

    let mut triangles = Vec::new();
    let mut verts: Vec<Vec3> = Vec::with_capacity(3);

    for raw_line in text.lines() {
        let line = raw_line.trim();
        if let Some(rest) = line.strip_prefix("vertex") {
            let nums: Vec<f32> = rest
                .split_whitespace()
                .filter_map(|tok| tok.parse::<f32>().ok())
                .collect();
            if nums.len() >= 3 && nums[0].is_finite() && nums[1].is_finite() && nums[2].is_finite() {
                verts.push(Vec3::new(nums[0], nums[1], nums[2]));
                if verts.len() == 3 {
                    triangles.push(Triangle {
                        v0: verts[0],
                        v1: verts[1],
                        v2: verts[2],
                    });
                    verts.clear();
                }
            }
        }
    }

    TriangleMesh::from_triangles_normalized(triangles)
        .ok_or_else(|| StudioError::StlParse("ASCII STL contained no valid triangles".to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ascii_stl_and_normalizes_to_plate() {
        let ascii = b"solid test\n\
            facet normal 0 0 1\n\
              outer loop\n\
                vertex 10 20 5\n\
                vertex 30 20 5\n\
                vertex 20 40 15\n\
              endloop\n\
            endfacet\n\
            endsolid test\n";
        let mesh = parse_stl(ascii).expect("valid ASCII STL");
        assert_eq!(mesh.triangles.len(), 1);
        assert!((mesh.bounds_mm[0] - 20.0).abs() < 1e-4);
        assert!((mesh.bounds_mm[1] - 20.0).abs() < 1e-4);
        assert!((mesh.bounds_mm[2] - 10.0).abs() < 1e-4);
        // Min Z must be shifted to 0.0
        assert!((mesh.triangles[0].v0.z).abs() < 1e-4);
    }

    #[test]
    fn parses_binary_stl_correctly() {
        let mut buf = vec![0u8; 84 + 50];
        buf[80..84].copy_from_slice(&1u32.to_le_bytes());
        let coords: [f32; 9] = [0.0, 0.0, 2.0, 10.0, 0.0, 2.0, 0.0, 10.0, 12.0];
        for (idx, val) in coords.iter().enumerate() {
            let off = 84 + 12 + idx * 4;
            buf[off..off + 4].copy_from_slice(&val.to_le_bytes());
        }
        let mesh = parse_stl(&buf).expect("valid binary STL");
        assert_eq!(mesh.triangles.len(), 1);
        assert!((mesh.bounds_mm[2] - 10.0).abs() < 1e-4);
    }
}
