use thiserror::Error;
use wasm_bindgen::JsValue;

#[derive(Debug, Error)]
pub enum StudioError {
    #[error("invalid parameter `{name}`: {reason}")]
    InvalidParameter { name: &'static str, reason: String },

    #[error("STL parse error: {0}")]
    StlParse(String),

    #[error("G-code parse error: {0}")]
    GcodeParse(String),

    #[error("X2D build volume exceeded: {0}")]
    BuildVolumeExceeded(String),

    #[error("no mesh or toolpath loaded; generate a vessel or import an STL / G-code first")]
    NoMeshLoaded,

    #[error("serialization failed: {0}")]
    Serialization(String),
}

impl From<StudioError> for JsValue {
    fn from(err: StudioError) -> Self {
        JsValue::from_str(&err.to_string())
    }
}
