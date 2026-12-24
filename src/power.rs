use std::sync::atomic::{AtomicBool, Ordering};

static AWAKE: AtomicBool = AtomicBool::new(false);

/// Keeps the display and system awake while `want` is true.
pub fn sync(want: bool) {
    if AWAKE.swap(want, Ordering::SeqCst) == want {
        return;
    }
    set_awake(want);
}

#[cfg(windows)]
fn set_awake(want: bool) {
    use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED};
    unsafe {
        if want {
            SetThreadExecutionState(ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED);
        } else {
            SetThreadExecutionState(ES_CONTINUOUS);
        }
    }
}

#[cfg(not(windows))]
fn set_awake(_want: bool) {
    // On macOS and Linux the overlay itself does not hold a sleep assertion.
}
