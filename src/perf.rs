use serde::Serialize;
use std::sync::Mutex;
use std::time::Instant;

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct PerfStats {
    pub cpu: f32,
    pub ram_mb: f32,
    pub cores: u32,
}

static PREV: Mutex<Option<(u64, Instant)>> = Mutex::new(None);

#[cfg(windows)]
fn process_times() -> Option<u64> {
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::System::Threading::{GetCurrentProcess, GetProcessTimes};
    unsafe {
        let mut creation = FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 };
        let mut exit = FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 };
        let mut kernel = FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 };
        let mut user = FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 };
        GetProcessTimes(GetCurrentProcess(), &mut creation, &mut exit, &mut kernel, &mut user).ok()?;
        let k = ((kernel.dwHighDateTime as u64) << 32) | kernel.dwLowDateTime as u64;
        let u = ((user.dwHighDateTime as u64) << 32) | user.dwLowDateTime as u64;
        Some(k + u)
    }
}

#[cfg(not(windows))]
fn process_times() -> Option<u64> {
    None
}

#[cfg(windows)]
fn ram_mb() -> f32 {
    use windows::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
    use windows::Win32::System::Threading::GetCurrentProcess;
    unsafe {
        let mut pmc = std::mem::zeroed::<PROCESS_MEMORY_COUNTERS>();
        pmc.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
        if GetProcessMemoryInfo(GetCurrentProcess(), &mut pmc, pmc.cb).is_ok() {
            return (pmc.WorkingSetSize as f64 / (1024.0 * 1024.0)) as f32;
        }
    }
    0.0
}

#[cfg(not(windows))]
fn ram_mb() -> f32 {
    if let Ok(text) = std::fs::read_to_string("/proc/self/statm") {
        let pages: f64 = text.split_whitespace().nth(1).and_then(|v| v.parse().ok()).unwrap_or(0.0);
        return (pages * 4096.0 / (1024.0 * 1024.0)) as f32;
    }
    0.0
}

pub fn stats() -> PerfStats {
    let now = Instant::now();
    let cores = std::thread::available_parallelism().map(|n| n.get() as u32).unwrap_or(1);
    let mut cpu = 0.0f32;
    if let Some(total) = process_times() {
        if let Ok(mut slot) = PREV.lock() {
            if let Some((prev_total, prev_at)) = *slot {
                let dt = now.duration_since(prev_at).as_secs_f64();
                if dt > 0.05 && total >= prev_total {
                    let cpu_s = (total - prev_total) as f64 / 1e7;
                    cpu = ((cpu_s / dt) * 100.0 / cores as f64) as f32;
                }
            }
            *slot = Some((total, now));
        }
    }
    PerfStats {
        cpu: (cpu * 10.0).round() / 10.0,
        ram_mb: (ram_mb() * 10.0).round() / 10.0,
        cores,
    }
}
