//! The C ABI the wasm module exports, so a host (the web build, Node tools) can drive the rules with no
//! wasm-bindgen: write JSON into memory from `md_alloc`, call `md_apply`, read the JSON result back.
//! It also keeps every ported rule reachable from an export, so the measured wasm size is the real one.

use crate::{apply, Action, Refusal, RunState};

/// Allocates `len` bytes for the host to write into.
#[no_mangle]
pub extern "C" fn md_alloc(len: usize) -> *mut u8 {
    let mut buffer = Vec::<u8>::with_capacity(len);
    let ptr = buffer.as_mut_ptr();
    std::mem::forget(buffer);
    ptr
}

/// Frees a buffer from `md_alloc` or a result from `md_apply`.
///
/// # Safety
/// `ptr` and `cap` must come from `md_alloc(cap)` or from an `md_apply` result.
#[no_mangle]
pub unsafe extern "C" fn md_free(ptr: *mut u8, cap: usize) {
    drop(Vec::from_raw_parts(ptr, 0, cap));
}

/// Plays one action. Input: `{"run": RunState, "action": Action}` as UTF-8 JSON. Output: a pointer to
/// `[len: u32 LE][json]`, the JSON being `{"run": ...}`, `{"unsupported": "feature"}` or `{"error": "..."}`.
///
/// # Safety
/// `ptr` must point to `len` readable bytes.
#[no_mangle]
pub unsafe extern "C" fn md_apply(ptr: *const u8, len: usize) -> *mut u8 {
    let input = std::slice::from_raw_parts(ptr, len);
    let out = match serde_json::from_slice::<serde_json::Value>(input) {
        Err(e) => serde_json::json!({ "error": e.to_string() }),
        Ok(mut value) => {
            let run = serde_json::from_value::<RunState>(value["run"].take());
            let action = serde_json::from_value::<Action>(value["action"].take());
            match (run, action) {
                (Ok(run), Ok(action)) => match apply(&run, &action) {
                    Ok(next) => serde_json::json!({ "run": next }),
                    Err(Refusal::Unsupported(feature)) => serde_json::json!({ "unsupported": feature }),
                },
                (Err(e), _) | (_, Err(e)) => serde_json::json!({ "error": e.to_string() }),
            }
        }
    };
    let json = out.to_string().into_bytes();
    let mut framed = Vec::with_capacity(json.len() + 4);
    framed.extend_from_slice(&(json.len() as u32).to_le_bytes());
    framed.extend_from_slice(&json);
    let ptr = framed.as_mut_ptr();
    std::mem::forget(framed);
    ptr
}
