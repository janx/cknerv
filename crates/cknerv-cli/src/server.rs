//! Boot wiring: assembles `cknerv-server` + `CkbDirectAdapter` +
//! `CellGalaxy` projection, mounts the SPA fallback, binds the listener,
//! optionally auto-opens the browser, then waits to be stopped — by Ctrl-C
//! or by the SIGTERM a service manager sends, which take the same save path.
//!
//! Derived state lives under `<workdir>/data/`; the server is handed that
//! data dir as its workdir, so `cknerv-server` persistence writes
//! `cknerv-state.json` there. The run's log lives beside it, under
//! `<workdir>/logs/`. The chain-generic API routes plus an axum SPA fallback
//! share a single port.

use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::Result;
use cknerv_adapter_ckb::{CkbCellDataReader, CkbDirectAdapter, CkbGalaxyCompositionHydrator};
use cknerv_adapter_ckbadger::CkbadgerEnrichmentSource;
use cknerv_core::{
    CellGalaxy, CompositionDemandSink, ObservedScriptsSink, SemanticsProjection,
    DEFAULT_REORG_WINDOW_BLOCKS,
};
use cknerv_server::{BrowserAccessPolicy, EnrichmentSource, ServerBuilder};

use axum::routing::get;

use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;

use crate::assets::{runtime_config_response, serve_spa, BUILD_VERSION};
use crate::config::ResolvedConfig;
use crate::log_file::{ServiceLog, LOG_DIR, LOG_FILE};

/// One filter, two sinks: the terminal, as before, and the service log at
/// `<workdir>/logs/cknerv.log` (see [`crate::log_file`]). `RUST_LOG` picks
/// the granularity for both, default INFO.
///
/// A workdir that cannot hold a log does not stop the dashboard — the run
/// goes on with the terminal alone and says so, once, where it can be read.
fn init_logging(workdir: &Path) {
    let env_filter = tracing_subscriber::EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info"));
    let (service_log, unavailable) = match ServiceLog::open(workdir) {
        Ok(log) => (Some(log), None),
        Err(error) => (None, Some(error)),
    };
    let log_path = service_log.as_ref().map(ServiceLog::path);
    tracing_subscriber::registry()
        .with(env_filter)
        .with(tracing_subscriber::fmt::layer())
        .with(service_log.map(|log| {
            tracing_subscriber::fmt::layer()
                .with_ansi(false)
                .with_writer(log)
        }))
        .init();

    log_panics();

    match (log_path, unavailable) {
        (Some(path), _) => tracing::info!("service log at {}", path.display()),
        (None, Some(error)) => tracing::warn!(
            "no service log on disk: {} could not be opened ({error}); logging to the terminal only",
            workdir.join(LOG_DIR).join(LOG_FILE).display()
        ),
        (None, None) => {}
    }
}

/// A panic is printed to stderr by the default hook and nowhere else, and a
/// panic inside a task does not even end the process. It is the one line a
/// log read after the fact most needs, so it is logged first and then
/// printed as it always was.
fn log_panics() {
    let print_panic = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |panic| {
        tracing::error!(target: "cknerv::panic", "{panic}");
        print_panic(panic);
    }));
}

pub async fn run(workdir: PathBuf, cfg: ResolvedConfig) -> Result<()> {
    init_logging(&workdir);

    // Derived state goes under <workdir>/data/. Hand the server that dir as
    // its workdir; persistence writes cknerv-state.json there.
    let state_dir = workdir.join("data");
    std::fs::create_dir_all(&state_dir)?;

    tracing::info!(
        "cknerv starting: rpc={}, port={}, workdir={}, cell_target={}, replay_block_override={:?}, exact_reorg_blocks={}, enrichment={}",
        cfg.rpc_url,
        cfg.port,
        workdir.display(),
        cfg.galaxy.cell_cap,
        cfg.backfill_blocks,
        DEFAULT_REORG_WINDOW_BLOCKS,
        cfg.ckbadger
            .as_ref()
            .map_or("disabled", |_| "ckbadger"),
    );

    // Restore only when the saved reservoir is known to satisfy the current
    // Cell target. Legacy fixed-window state reports target=0; increasing
    // `cell_cap` also invalidates the old reservoir. In either case start from
    // empty derived state and let the boot checkpoint atomically replace the
    // file. An explicit diagnostic block override likewise requests a fresh
    // one-run replay rather than silently losing to the resume cursor.
    let persisted_cursor = cknerv_server::peek_restored_chain_cursor(&state_dir);
    let restore_persisted = cfg.backfill_blocks.is_none()
        && persisted_cursor
            .as_ref()
            .is_some_and(|cursor| cursor.hydrated_cell_target >= cfg.galaxy.cell_cap);
    if let Some(cursor) = persisted_cursor.as_ref() {
        if !restore_persisted {
            tracing::info!(
                "saved Cell reservoir target {} does not satisfy requested {} (or a replay override is active); rebuilding",
                cursor.hydrated_cell_target,
                cfg.galaxy.cell_cap,
            );
        }
    }
    let resume_cursor = restore_persisted.then_some(persisted_cursor).flatten();
    let resume_tip = resume_cursor.as_ref().map(|cursor| cursor.tip);
    if let Some(tip) = resume_tip {
        tracing::info!(
            "restored state found (tip {tip}); skipping backfill, resuming forward poll"
        );
    }
    let mut adapter = CkbDirectAdapter::new(cfg.rpc_url.clone())
        .with_cell_target(cfg.galaxy.cell_cap)
        .with_reorg_window_blocks(DEFAULT_REORG_WINDOW_BLOCKS as u64)
        .with_resume_from(resume_tip)
        .with_resume_anchors(
            resume_cursor
                .map(|cursor| cursor.recent_blocks)
                .unwrap_or_default(),
        );
    if let Some(blocks) = cfg.backfill_blocks {
        adapter = adapter.with_backfill_blocks(blocks);
    }
    if let Some(name) = cfg.hosted.as_deref() {
        adapter = adapter.with_node("ckb:local", name);
    }
    let galaxy_config = cknerv_core::projection::cells::CellGalaxyConfig {
        cell_cap: cfg.galaxy.cell_cap,
        recent_links_cap: cfg.galaxy.recent_links_cap,
        // Forty-eight rollback blocks plus their parent proof fit inside the
        // server's persisted 50-block canonical evidence ring. Deeper changes
        // rebuild the profile-selected replay window instead of keeping every
        // boot mutation in the undo journal.
        reorg_window_blocks: DEFAULT_REORG_WINDOW_BLOCKS,
    };
    let runtime_galaxy = cfg.galaxy.clone();
    let runtime_enrichment_source = cfg.ckbadger.as_ref().map(|_| "ckbadger");
    let runtime_hosted = cfg.hosted.clone();
    let composition_rpc_url = cfg.rpc_url.clone();
    let composition_target = cfg.galaxy.cell_cap;
    let ckbadger_source = cfg
        .ckbadger
        .as_ref()
        .map(|ckbadger| {
            CkbadgerEnrichmentSource::new(ckbadger.api_url.clone()).map(|source| {
                source
                    .with_max_lag_blocks(ckbadger.max_lag_blocks)
                    .with_galaxy_composition_hydrator(
                        CkbGalaxyCompositionHydrator::new(composition_rpc_url.clone()),
                        composition_target,
                    )
            })
        })
        .transpose()?;
    let configured_semantics_source = ckbadger_source
        .as_ref()
        .map(|source| (source.name(), source.capabilities()));

    // One slot, shared: the display plane publishes what its composition
    // is short of, and the enrichment supervisor is the only thing in a
    // position to go find it.
    let composition_demand = Arc::new(CompositionDemandSink::new());
    // Same arrangement for script identity: the Cell projection publishes
    // which scripts it is holding, and the enrichment supervisor is the only
    // thing that can go find out what they are called.
    let observed_scripts = Arc::new(ObservedScriptsSink::new());
    let mut builder = ServerBuilder::new()
        .browser_access(if cfg.hosted.is_some() {
            BrowserAccessPolicy::PublicReadOnly
        } else {
            BrowserAccessPolicy::LoopbackOnly
        })
        .add_adapter(adapter)
        .add_projection(
            CellGalaxy::with_config(galaxy_config)
                .with_composition_demand_sink(composition_demand.clone())
                .with_observed_scripts_sink(observed_scripts.clone()),
        )
        .add_enrichment_projection(SemanticsProjection::new(configured_semantics_source))
        .composition_demand_sink(composition_demand)
        .observed_scripts_sink(observed_scripts)
        .workdir(state_dir.clone())
        .restore_persisted(restore_persisted)
        // Same stamp the SPA gets in its runtime config, so a bug report
        // and `/api/health` name the same commit.
        .build_version(BUILD_VERSION);
    // Outside the ckbadger arm on purpose: a Cell's data is chain truth, so
    // the reader that fetches it is the node and the route exists in every
    // mode. The dashboard's hex reader is the one surface that needs a
    // payload longer than the prefix a snapshot can afford to carry.
    builder = builder.cell_data_reader(CkbCellDataReader::new(cfg.rpc_url.clone()));
    if let Some(source) = ckbadger_source {
        // The restore reads a file and asks the node about every outpoint
        // in it — ckbadger is not involved. It is wired here anyway
        // because it cannot matter anywhere else: the file only exists if
        // ckbadger curated a composition on some earlier run, and without
        // ckbadger the stage is meant to be canonical anyway. A second
        // hydrator rather than the one the source already holds, because
        // the source owns its copy and this one is a bare RPC client.
        builder = builder
            .galaxy_composition_hydrator(CkbGalaxyCompositionHydrator::new(composition_rpc_url))
            .enrichment_source(source);
    }
    let (cknerv_router, handle) = builder.build()?;

    let runtime_config_route = get(move || {
        let runtime_galaxy = runtime_galaxy.clone();
        let runtime_hosted = runtime_hosted.clone();
        async move {
            runtime_config_response(
                BUILD_VERSION,
                runtime_galaxy,
                runtime_enrichment_source,
                runtime_hosted.as_deref(),
            )
        }
    });
    let app = cknerv_router
        .route("/runtime-config.js", runtime_config_route)
        .fallback(serve_spa);

    let addr = SocketAddr::from(([127, 0, 0, 1], cfg.port));
    let listener = tokio::net::TcpListener::bind(addr).await?;

    if let Some(name) = cfg.hosted.as_deref() {
        tracing::info!(hosted = name, "public read-only dashboard listening at http://{addr}; publish through a same-machine HTTPS reverse proxy");
    } else {
        tracing::info!("dashboard at http://localhost:{}", cfg.port);
    }
    if cfg.open {
        crate::open_browser::open(cfg.port);
    }

    let server_task = tokio::spawn(async move {
        if let Err(e) = axum::serve(listener, app).await {
            tracing::error!("axum::serve exited with error: {e}");
        }
    });

    let signal = wait_for_stop().await?;
    tracing::info!("{signal} received, shutting down...");

    // Persist BEFORE shutdown: `save` borrows `&self`, `shutdown` consumes
    // `self`. Next boot's peek_restored_tip resumes instead of re-backfilling.
    match handle.save() {
        Ok(()) => tracing::info!("state persisted to {}", state_dir.display()),
        Err(e) => tracing::warn!("failed to persist state on exit: {e}"),
    }

    handle.shutdown().await;
    server_task.abort();

    Ok(())
}

/// Block until something asks the process to stop, and name what did.
///
/// Ctrl-C is how a person stops cknerv; SIGTERM is how everything else does —
/// `systemctl stop`, `docker stop`, a deploy script rolling the binary
/// forward. Waiting only on the first meant every supervised stop was an
/// unsaved kill: no checkpoint, so the next boot rebuilt derived state from
/// zero and re-issued revisions every held tab had already passed. Both
/// signals take the identical graceful-save path below.
#[cfg(unix)]
async fn wait_for_stop() -> Result<&'static str> {
    use tokio::signal::unix::{signal, SignalKind};

    let mut terminate = signal(SignalKind::terminate())?;
    tokio::select! {
        result = tokio::signal::ctrl_c() => {
            result?;
            Ok("Ctrl-C")
        }
        _ = terminate.recv() => Ok("SIGTERM"),
    }
}

#[cfg(not(unix))]
async fn wait_for_stop() -> Result<&'static str> {
    tokio::signal::ctrl_c().await?;
    Ok("Ctrl-C")
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The hook is process-wide, so this is the only test that installs it;
    /// it chains to the hook before it, which is what every other test's
    /// panic still reaches.
    #[test]
    fn a_panic_is_logged_before_it_is_printed() {
        let mut workdir = std::env::temp_dir();
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        workdir.push(format!("cknerv-panic-log-{nanos}"));
        let log = ServiceLog::open(&workdir).unwrap();
        let path = log.path();
        let subscriber = tracing_subscriber::registry().with(
            tracing_subscriber::fmt::layer()
                .with_ansi(false)
                .with_writer(log),
        );

        log_panics();
        tracing::subscriber::with_default(subscriber, || {
            let caught = std::panic::catch_unwind(|| panic!("the reducer lost its channel"));
            assert!(caught.is_err());
        });

        let text = std::fs::read_to_string(&path).unwrap();
        assert!(text.contains("ERROR cknerv::panic: panicked at "), "{text}");
        assert!(text.contains("server.rs"), "the line names where: {text}");
        assert!(text.contains("the reducer lost its channel"), "{text}");
        let _ = std::fs::remove_dir_all(&workdir);
    }
}
