//! The service log on disk: `<workdir>/logs/cknerv.log`.
//!
//! Until this module the only sink was the terminal `cknerv run` was started
//! from, so a warning that scrolled away — or a run whose terminal nobody
//! could read — left nothing to diagnose it by. The file is a second sink for
//! the SAME events at the SAME level (`RUST_LOG`, default `info`): one filter,
//! two places, so the file never knows more or less than the terminal showed.
//! Each sink stamps an event with its own clock read, microseconds apart.
//!
//! It lives beside `data/`, not inside it: `cknerv purge` deletes derived
//! state, and the log is the evidence of why that state was purged.
//!
//! Bounded, like everything else here. The live file is renamed to
//! `cknerv.log.1` — replacing the one before it — when the next event would
//! take it past [`MAX_LOG_FILE_BYTES`], so a workdir holds at most two files
//! and the newest lines are never the ones dropped. A single event larger
//! than the cap still lands whole, in a file of its own.
//!
//! Every event is one `write` straight to the file, unbuffered: what was
//! logged before a crash is on disk after it.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use tracing_subscriber::fmt::MakeWriter;

pub const LOG_DIR: &str = "logs";
pub const LOG_FILE: &str = "cknerv.log";
pub const ROTATED_LOG_FILE: &str = "cknerv.log.1";
/// The most one log file holds before it is set aside. Two files of this
/// size are the whole footprint: at `info` a healthy run writes a few lines
/// per block-less minute, and a source failing every refresh — the case this
/// file exists for — some three thousand lines a day.
pub const MAX_LOG_FILE_BYTES: u64 = 8 * 1024 * 1024;

/// A cloneable handle on the one open log file. Clones share the file and
/// its byte count, so every writer the subscriber makes rotates together.
#[derive(Clone)]
pub struct ServiceLog {
    state: Arc<Mutex<State>>,
}

struct State {
    dir: PathBuf,
    file: File,
    /// Bytes in the live file, counted here rather than asked of the
    /// filesystem on every event. One cknerv owns a workdir.
    written: u64,
    max_bytes: u64,
}

impl ServiceLog {
    /// Open `<workdir>/logs/cknerv.log` for appending, creating both. A run
    /// continues the file the last one left, so the lines before a restart
    /// and the lines after it read as one history.
    pub fn open(workdir: &Path) -> io::Result<Self> {
        Self::open_bounded(workdir, MAX_LOG_FILE_BYTES)
    }

    fn open_bounded(workdir: &Path, max_bytes: u64) -> io::Result<Self> {
        let dir = workdir.join(LOG_DIR);
        fs::create_dir_all(&dir)?;
        let file = open_append(&dir.join(LOG_FILE))?;
        let written = file.metadata()?.len();
        Ok(Self {
            state: Arc::new(Mutex::new(State {
                dir,
                file,
                written,
                max_bytes,
            })),
        })
    }

    pub fn path(&self) -> PathBuf {
        self.lock().dir.join(LOG_FILE)
    }

    /// A writer that panicked mid-event has poisoned nothing worth
    /// protecting: the file and its count are still the file and its count.
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl State {
    fn write_event(&mut self, event: &[u8]) -> io::Result<()> {
        let length = event.len() as u64;
        if self.written > 0 && self.written.saturating_add(length) > self.max_bytes {
            self.rotate()?;
        }
        self.file.write_all(event)?;
        self.written = self.written.saturating_add(length);
        Ok(())
    }

    fn rotate(&mut self) -> io::Result<()> {
        let live = self.dir.join(LOG_FILE);
        match fs::rename(&live, self.dir.join(ROTATED_LOG_FILE)) {
            Ok(()) => self.file = open_append(&live)?,
            // The bound outranks the history: a file that cannot be set
            // aside is emptied where it stands rather than left to grow.
            Err(_) => self.file.set_len(0)?,
        }
        self.written = 0;
        Ok(())
    }
}

fn open_append(path: &Path) -> io::Result<File> {
    OpenOptions::new().create(true).append(true).open(path)
}

impl Write for ServiceLog {
    /// The subscriber hands over one formatted event per call, and it is
    /// taken whole: an event is never split across two files.
    fn write(&mut self, event: &[u8]) -> io::Result<usize> {
        self.lock().write_event(event)?;
        Ok(event.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        self.lock().file.flush()
    }
}

impl<'a> MakeWriter<'a> for ServiceLog {
    type Writer = ServiceLog;

    fn make_writer(&'a self) -> Self::Writer {
        self.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    use tracing_subscriber::layer::SubscriberExt;

    fn tmpdir(name: &str) -> PathBuf {
        let mut path = std::env::temp_dir();
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        path.push(format!("cknerv-log-{name}-{nanos}"));
        fs::create_dir_all(&path).unwrap();
        path
    }

    fn read(workdir: &Path, file: &str) -> String {
        fs::read_to_string(workdir.join(LOG_DIR).join(file)).unwrap()
    }

    /// The reason the file exists: a warning the terminal showed is on disk,
    /// at the level it was logged at, without the terminal's colour codes.
    #[test]
    fn a_warning_reaches_the_disk_as_plain_text() {
        let workdir = tmpdir("warn");
        let log = ServiceLog::open(&workdir).unwrap();
        assert_eq!(log.path(), workdir.join("logs").join("cknerv.log"));

        let subscriber = tracing_subscriber::registry().with(
            tracing_subscriber::fmt::layer()
                .with_ansi(false)
                .with_writer(log),
        );
        tracing::subscriber::with_default(subscriber, || {
            tracing::warn!(
                target: "cknerv-server",
                capability = "asset_ecosystem",
                "optional enrichment refresh failed: shares exceed 100%"
            );
            tracing::info!("dashboard at http://localhost:7001");
        });

        let text = read(&workdir, LOG_FILE);
        let lines: Vec<&str> = text.lines().collect();
        assert_eq!(lines.len(), 2, "one event, one line: {text:?}");
        assert!(lines[0].contains(" WARN cknerv-server: optional enrichment refresh failed"));
        assert!(lines[0].contains("capability=\"asset_ecosystem\""));
        assert!(lines[1].contains(" INFO "));
        assert!(!text.contains('\u{1b}'), "no ANSI escapes in a file");
        let _ = fs::remove_dir_all(&workdir);
    }

    #[test]
    fn a_restart_continues_the_file_the_last_run_left() {
        let workdir = tmpdir("append");
        ServiceLog::open(&workdir)
            .unwrap()
            .write_all(b"first run\n")
            .unwrap();
        ServiceLog::open(&workdir)
            .unwrap()
            .write_all(b"second run\n")
            .unwrap();

        assert_eq!(read(&workdir, LOG_FILE), "first run\nsecond run\n");
        assert!(!workdir.join(LOG_DIR).join(ROTATED_LOG_FILE).exists());
        let _ = fs::remove_dir_all(&workdir);
    }

    /// Two files, the newest lines kept, the oldest file the one that goes.
    #[test]
    fn the_log_is_two_bounded_files_and_the_newest_lines_survive() {
        let workdir = tmpdir("rotate");
        let mut log = ServiceLog::open_bounded(&workdir, 32).unwrap();

        // 3 × 10 bytes fit in 32; the fourth would not.
        for line in ["line 0001\n", "line 0002\n", "line 0003\n"] {
            log.write_all(line.as_bytes()).unwrap();
        }
        assert!(!workdir.join(LOG_DIR).join(ROTATED_LOG_FILE).exists());

        log.write_all(b"line 0004\n").unwrap();
        assert_eq!(read(&workdir, LOG_FILE), "line 0004\n");
        assert_eq!(
            read(&workdir, ROTATED_LOG_FILE),
            "line 0001\nline 0002\nline 0003\n"
        );

        // A second rotation replaces the set-aside file: never a third.
        for line in ["line 0005\n", "line 0006\n", "line 0007\n"] {
            log.write_all(line.as_bytes()).unwrap();
        }
        assert_eq!(read(&workdir, LOG_FILE), "line 0007\n");
        assert_eq!(
            read(&workdir, ROTATED_LOG_FILE),
            "line 0004\nline 0005\nline 0006\n"
        );
        let entries = fs::read_dir(workdir.join(LOG_DIR)).unwrap().count();
        assert_eq!(entries, 2);
        let _ = fs::remove_dir_all(&workdir);
    }

    /// The count survives a restart: a file the last run nearly filled is
    /// set aside by the first event that would overfill it.
    #[test]
    fn a_reopened_file_counts_what_it_already_holds() {
        let workdir = tmpdir("reopen");
        ServiceLog::open_bounded(&workdir, 32)
            .unwrap()
            .write_all(b"thirty bytes from the last run\n")
            .unwrap();

        ServiceLog::open_bounded(&workdir, 32)
            .unwrap()
            .write_all(b"new\n")
            .unwrap();

        assert_eq!(read(&workdir, LOG_FILE), "new\n");
        assert_eq!(
            read(&workdir, ROTATED_LOG_FILE),
            "thirty bytes from the last run\n"
        );
        let _ = fs::remove_dir_all(&workdir);
    }

    #[test]
    fn an_event_larger_than_the_cap_lands_whole_in_a_file_of_its_own() {
        let workdir = tmpdir("oversize");
        let mut log = ServiceLog::open_bounded(&workdir, 8).unwrap();
        log.write_all(b"small\n").unwrap();
        log.write_all(b"an event far past eight bytes\n").unwrap();

        assert_eq!(read(&workdir, LOG_FILE), "an event far past eight bytes\n");
        assert_eq!(read(&workdir, ROTATED_LOG_FILE), "small\n");

        // And an empty file is never rotated to make room that is not there.
        let empty = tmpdir("oversize-first");
        let mut log = ServiceLog::open_bounded(&empty, 8).unwrap();
        log.write_all(b"an event far past eight bytes\n").unwrap();
        assert!(!empty.join(LOG_DIR).join(ROTATED_LOG_FILE).exists());

        let _ = fs::remove_dir_all(&workdir);
        let _ = fs::remove_dir_all(&empty);
    }

    /// The caller logs to the terminal alone when this fails; it must fail
    /// rather than panic or write somewhere else.
    #[test]
    fn a_workdir_that_cannot_hold_a_log_is_an_error() {
        let workdir = tmpdir("blocked");
        fs::write(workdir.join(LOG_DIR), b"a file where the directory goes").unwrap();

        assert!(ServiceLog::open(&workdir).is_err());
        let _ = fs::remove_dir_all(&workdir);
    }
}
