use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Component, Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex, RwLock};
use std::thread;
use std::time::Duration;

use chrono::{DateTime, Utc};
use regex::Regex;
use serde_json::{Map, Value, json};
use tempfile::NamedTempFile;
use uuid::Uuid;
use walkdir::WalkDir;

use crate::error::{StudioResult, error};
use crate::model::{
    AppConfig, CONFIG_SCHEMA_VERSION, CommandResult, CommandStatus, ConfigureRequest,
    DesktopStatus, MAX_DIAGNOSTIC_BYTES, ModelPull, PROJECT_PACKAGE_CONTRACT, SIDECAR_KIND,
    StudioRun, synthetic_document, tail,
};

const MAX_PROJECTS: usize = 250;
const MAX_PREFLIGHT_EXECUTORS: usize = 16;
const MAX_IMPORTED_ASSETS: usize = 64;

pub struct StudioService {
    config_path: PathBuf,
    config: RwLock<AppConfig>,
    runs: Mutex<HashMap<String, StudioRun>>,
    processes: Mutex<HashMap<String, Arc<Mutex<Child>>>>,
    model_pulls: Mutex<HashMap<String, ModelPull>>,
    asking: Mutex<Option<Arc<Mutex<Child>>>>,
}

include!("service_projects.rs");
include!("service_support.rs");
include!("service_setup.rs");

include!("service_tools.rs");

include!("service_ask.rs");

include!("service_runs.rs");

include!("service_run_support.rs");
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn runtime_version_parsing_rejects_unknown_and_orders_numeric_components() {
        assert_eq!(
            parse_runtime_version("mere.run 0.50.0"),
            Some(vec![0, 50, 0])
        );
        assert_eq!(parse_runtime_version("0.24.0"), Some(vec![0, 24, 0]));
        assert!(parse_runtime_version("unversioned").is_none());
        assert!(parse_runtime_version("mere.run 0.50.0") > parse_runtime_version("0.24.0"));
    }

    #[cfg(unix)]
    #[test]
    fn managed_workflow_tools_use_the_runtime_and_ignore_the_old_self_override() {
        use std::os::unix::fs::PermissionsExt;

        let directory = tempfile::tempdir().expect("temporary workspace");
        let runtime = directory.path().join("mere.run");
        fs::write(&runtime, r#"#!/bin/sh
case "$*" in
  'plugin run mere-dataset-tools -- manifest --json')
    echo '{"name":"mere-dataset-tools","version":"0.4.1"}' ;;
  'plugin run mere-dataset-tools -- graph templates list --json')
    echo '{"contract_version":"mere.run/graph-template-catalog.v1","templates":[{"id":"image-repair-composite"}]}' ;;
  *) exit 2 ;;
esac
"#).expect("write runtime fixture");
        fs::set_permissions(&runtime, fs::Permissions::from_mode(0o700))
            .expect("launchable fixture");
        let service = StudioService::new(directory.path().join("app")).expect("service");
        {
            let mut config = service.config.write().expect("configuration");
            config.mere_run_command = Some(runtime.clone());
            config.workflow_tools_command = Some(runtime);
        }
        let status = service.status().workflow_tools;
        assert!(status.available);
        assert_eq!(status.version.as_deref(), Some("0.4.1"));
        assert!(status.path.is_none());
        let templates = service.templates().expect("managed templates");
        assert_eq!(
            templates["document"]["result"]["templates"][0]["id"],
            "image-repair-composite"
        );
    }

    #[cfg(unix)]
    fn service_with_runtime(directory: &Path, script: &str) -> Arc<StudioService> {
        use std::os::unix::fs::PermissionsExt;

        let runtime = directory.join("mere.run");
        fs::write(&runtime, script).expect("write runtime fixture");
        fs::set_permissions(&runtime, fs::Permissions::from_mode(0o700))
            .expect("launchable fixture");
        let service = StudioService::new(directory.join("app")).expect("service");
        service
            .config
            .write()
            .expect("configuration")
            .mere_run_command = Some(runtime);
        Arc::new(service)
    }

    #[cfg(unix)]
    #[test]
    fn asking_uses_an_installed_model_and_reports_why_it_could_not_answer() {
        let directory = tempfile::tempdir().expect("temporary workspace");
        let service = service_with_runtime(
            directory.path(),
            r#"#!/bin/sh
case "$*" in
  *"--model text-good --require-installed"*"--prompt Make it night") echo '{"changes":[]}' ;;
  *) echo 'loading' >&2; echo 'model is not installed' >&2; exit 3 ;;
esac
"#,
        );
        let ask = |model: &str| {
            service.ask(json!({ "model": model, "system": "Edit", "prompt": "Make it night" }))
        };
        assert_eq!(
            ask("text-good").expect("answer")["reply"],
            "{\"changes\":[]}\n"
        );
        let failure = ask("text-gone").expect_err("missing model").to_string();
        assert!(failure.contains("model is not installed"), "{failure}");
        assert_eq!(
            service.cancel_ask().expect("nothing to stop")["cancelled"],
            false
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_question_can_be_stopped_and_another_asked() {
        let directory = tempfile::tempdir().expect("temporary workspace");
        let service = service_with_runtime(directory.path(), "#!/bin/sh\nexec sleep 30\n");
        let request = json!({ "model": "text-slow", "system": "Edit", "prompt": "Anything" });
        let asking = {
            let (service, request) = (Arc::clone(&service), request.clone());
            thread::spawn(move || service.ask(request))
        };
        while service.asking.lock().expect("ask lock").is_none() {
            thread::sleep(Duration::from_millis(5));
        }
        assert!(service.ask(request).is_err());
        assert_eq!(service.cancel_ask().expect("stopped")["cancelled"], true);
        assert_eq!(
            asking.join().expect("thread").expect("cancelled answer")["cancelled"],
            true
        );
        assert!(service.asking.lock().expect("ask lock").is_none());
    }

    #[test]
    fn studio_run_records_leave_cli_run_destinations_empty() {
        let root = tempfile::tempdir().expect("temporary app data");
        let app_data = root.path().join("app-data");
        let service = StudioService::new(app_data.clone()).expect("service");
        let run_directory = service.workspace().join("runs/local-verification-123");
        let run = StudioRun {
            id: "123".to_owned(),
            executor: "local".to_owned(),
            run_directory: run_directory.clone(),
            graph_path: root.path().join("workflow.json"),
            inputs_path: root.path().join("inputs.json"),
            state: "starting".to_owned(),
            created_at: now(),
            updated_at: now(),
            exit_code: None,
            result: Value::Null,
            stderr: String::new(),
            remote_reference: None,
            history: Vec::new(),
        };
        service.persist_run(&run).expect("persist Studio record");
        assert!(!run_directory.exists());
        assert!(
            service
                .workspace()
                .join(".mere-graph-studio/run-records/123.json")
                .is_file()
        );
        let restored = StudioService::new(app_data).expect("restore service");
        assert_eq!(
            restored
                .required_run("123")
                .expect("restored run")
                .run_directory,
            run_directory
        );
    }

    fn fixture_graph() -> Value {
        json!({
            "schema_version": 1,
            "kind": "mere.run/workflow-graph",
            "name": "fixture",
            "inputs": {},
            "nodes": [],
            "outputs": {},
        })
    }

    #[test]
    fn local_project_contract_needs_no_identity_or_network() {
        let root = tempfile::tempdir().expect("temporary app data");
        let service = StudioService::new(root.path().to_path_buf()).expect("service");
        let config = ConfigureRequest {
            workspace: root.path().join("workspace").display().to_string(),
            mere_run_command: std::env::current_exe()
                .expect("test executable")
                .display()
                .to_string(),
            workflow_tools_command: String::new(),
            onboarding_complete: true,
        };
        let status = service.configure(config).expect("configure");
        assert!(status.onboarding_complete);
        assert_eq!(
            status.workspace,
            root.path()
                .join("workspace")
                .canonicalize()
                .expect("workspace")
                .display()
                .to_string()
        );
        service
            .save_project(json!({
                "path": "workflows/fixture",
                "graph": fixture_graph(),
                "inputs": { "prompt": "portable" },
                "sidecar": default_sidecar(),
            }))
            .expect("save project");
        let project = service
            .load_project("workflows/fixture")
            .expect("load project");
        assert_eq!(project["graph"], fixture_graph());
        assert_eq!(project["inputs"], json!({ "prompt": "portable" }));
        assert!(project["graph"].get("viewport").is_none());
    }

    #[test]
    fn project_package_round_trips_through_the_native_contract() {
        let root = tempfile::tempdir().expect("temporary app data");
        let service = StudioService::new(root.path().to_path_buf()).expect("service");
        let document = json!({
            "graph": fixture_graph(),
            "inputs": { "prompt": "portable" },
            "sidecar": default_sidecar(),
        });

        let package = service
            .export_project(document.clone())
            .expect("export project");
        assert_eq!(
            package["contract_version"],
            Value::String(PROJECT_PACKAGE_CONTRACT.to_owned())
        );
        assert_eq!(
            service.import_project(package).expect("import project"),
            document
        );
        assert!(
            service
                .import_project(json!({
                    "contract_version": "unsupported",
                    "graph": fixture_graph(),
                    "inputs": {},
                    "sidecar": default_sidecar(),
                }))
                .is_err()
        );
    }

    #[test]
    fn dropped_assets_are_copied_into_the_workspace_and_read_back_safely() {
        let root = tempfile::tempdir().expect("temporary app data");
        let source = root.path().join("hero image.png");
        fs::write(&source, b"portable-image").expect("source asset");
        let service = StudioService::new(root.path().join("app-data")).expect("service");
        service
            .configure(ConfigureRequest {
                workspace: root.path().join("workspace").display().to_string(),
                mere_run_command: std::env::current_exe()
                    .expect("test executable")
                    .display()
                    .to_string(),
                workflow_tools_command: String::new(),
                onboarding_complete: true,
            })
            .expect("configure");

        let imported = service
            .import_assets(json!({ "paths": [source.display().to_string()] }))
            .expect("import");
        let path = imported["assets"][0]["path"]
            .as_str()
            .expect("relative path");
        assert!(path.starts_with("assets/"));
        assert_eq!(imported["assets"][0]["content_type"], "image/png");
        assert_eq!(
            service.input_asset_bytes(path).expect("asset bytes"),
            b"portable-image"
        );
        assert!(service.input_asset_bytes("../hero image.png").is_err());
    }

    #[test]
    fn rejects_escape_paths_and_undeclared_artifact_references() {
        assert!(validate_relative_path("../escape", "project").is_err());
        assert!(validate_relative_path("workflows/valid", "project").is_ok());
        assert!(validate_artifact_path("../secret").is_err());
        assert!(validate_artifact_path("outputs/image.png").is_ok());
    }

    #[test]
    fn reused_run_outputs_are_declared_and_copied_into_independent_assets() {
        let root = tempfile::tempdir().expect("temporary app data");
        let service = StudioService::new(root.path().join("app-data")).expect("service");
        let directory = root.path().join("run");
        fs::create_dir_all(&directory).expect("run directory");
        fs::write(directory.join("output.png"), b"finished-image").expect("artifact");
        fs::write(directory.join("private.txt"), b"private").expect("undeclared file");
        write_json_atomic(
            &directory.join("run.json"),
            &json!({
                "outputs": [{ "name": "image", "path": "output.png" }]
            }),
        )
        .expect("manifest");
        let run = StudioRun {
            id: "fixture".to_owned(),
            executor: "local".to_owned(),
            run_directory: directory.clone(),
            graph_path: directory.join("workflow.json"),
            inputs_path: directory.join("inputs.json"),
            state: "finished".to_owned(),
            created_at: now(),
            updated_at: now(),
            exit_code: Some(0),
            result: Value::Null,
            stderr: String::new(),
            remote_reference: None,
            history: Vec::new(),
        };
        service
            .runs
            .lock()
            .expect("runs lock")
            .insert(run.id.clone(), run);
        assert!(
            service
                .import_run_artifact(json!({ "id": "fixture", "path": "private.txt" }))
                .is_err()
        );
        assert!(
            service
                .import_run_artifact(json!({ "id": "fixture", "path": "../private.txt" }))
                .is_err()
        );
        let imported = service
            .import_run_artifact(json!({ "id": "fixture", "path": "output.png" }))
            .expect("reuse output");
        let asset_path = imported["asset"]["path"].as_str().expect("asset path");
        fs::remove_file(directory.join("output.png")).expect("remove original");
        assert_eq!(
            service.input_asset_bytes(asset_path).expect("copied asset"),
            b"finished-image"
        );
    }

    #[test]
    fn discovers_nested_remote_references_and_states() {
        let document =
            json!({ "nested": [{ "reference": "relay://fleet/job-1", "state": "queued" }] });
        assert_eq!(
            find_remote_reference(&document),
            Some("relay://fleet/job-1")
        );
        assert_eq!(find_run_state(&document), Some("queued"));
    }

    #[test]
    fn parses_download_progress_line() {
        let progress =
            parse_pull_progress("[image-zimage-nano] 45%  120 MB / 260 MB  30 MB/s  ETA 5s");
        assert_eq!(progress.percent, Some(45.0));
        assert_eq!(progress.received_bytes, Some(120 * 1024 * 1024));
        assert_eq!(progress.total_bytes, Some(260 * 1024 * 1024));
        assert!(!progress.installing);
    }

    #[test]
    fn recognises_extract_phase_as_installing() {
        let progress = parse_pull_progress("Extracting model weights…");
        assert!(progress.installing);
        assert_eq!(progress.percent, None);
    }

    #[test]
    fn parses_binary_byte_units() {
        assert_eq!(parse_byte_size("2", "GiB"), Some(2 * 1024 * 1024 * 1024));
        assert_eq!(parse_byte_size("512", "B"), Some(512));
        assert_eq!(
            parse_byte_size("1.5", "MB"),
            Some((1.5 * 1024.0 * 1024.0) as u64)
        );
        assert_eq!(parse_byte_size("3", "furlongs"), None);
    }

    #[test]
    fn validates_model_ids() {
        assert!(validate_model_id("image-krea2-raw").is_ok());
        assert!(validate_model_id("video-ltx-av").is_ok());
        assert!(validate_model_id("Image-Bad").is_err());
        assert!(validate_model_id("has space").is_err());
        assert!(validate_model_id("").is_err());
    }

    #[test]
    fn frequent_progress_never_hides_a_change_of_state() {
        let directory = tempfile::tempdir().expect("temporary run");
        let path = directory.path().join("events.jsonl");
        let mut lines = vec![json!({ "type": "node_finished", "node_id": "still", "sequence": 0 })];
        lines.extend((1..=600).map(
            |sequence| json!({ "type": "node_progress", "node_id": "clip", "sequence": sequence }),
        ));
        let mut content = lines
            .iter()
            .map(Value::to_string)
            .collect::<Vec<_>>()
            .join("\n");
        // The engine may be halfway through writing the next line.
        content.push_str("\n{\"type\":\"node_pro");
        fs::write(&path, content).expect("write events");

        let events = read_run_events(&path).expect("read events");
        assert_eq!(events.len(), 1 + RECENT_PROGRESS_PER_NODE);
        assert_eq!(events[0]["type"], "node_finished");
        assert_eq!(events[RECENT_PROGRESS_PER_NODE]["sequence"], 600);
    }
}
