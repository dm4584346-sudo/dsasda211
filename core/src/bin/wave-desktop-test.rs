//! Runs the backend on a PC for testing: `wave-desktop-test <folder with ui/>`; open
//! http://127.0.0.1:<WAVE_PORT>/ui/index.html?k=<WAVE_KEY> in a browser.
fn main() {
    let root = std::env::args().nth(1).unwrap_or_else(|| ".".into());
    std::process::exit(wavenode::run(std::path::Path::new(&root)));
}
