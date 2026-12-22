// Asking a local text model for workflow changes. Studio sends the question and
// returns the words; the interface decides what they may change.

const ASK_MAX_TOKENS: &str = "1600";
const ASK_TEMPERATURE: &str = "0.2";

/// Always an installed model on this computer: `--require-installed` makes the
/// engine refuse rather than download one, and nothing leaves the machine.
fn ask_arguments(model: &str, system: &str, prompt: &str) -> Vec<String> {
    [
        "text", "chat", "--model", model, "--require-installed", "--quiet", "--no-thinking",
        "--temperature", ASK_TEMPERATURE, "--max-tokens", ASK_MAX_TOKENS, "--system", system, "--prompt", prompt,
    ]
    .map(str::to_owned)
    .to_vec()
}

impl StudioService {
    /// Runs one question at a time and waits for the whole answer.
    pub fn ask(&self, request: Value) -> StudioResult<Value> {
        let object = required_map(&request, "ask request")?;
        let model = required_string(object, "model", None)?;
        validate_model_id(model)?;
        let system = required_string(object, "system", None)?;
        let prompt = required_string(object, "prompt", None)?;
        let command = self.mere_run_command()?;

        let (child, stdout_reader, stderr_reader) = {
            let mut asking = self.asking.lock().expect("ask lock poisoned");
            if asking.is_some() {
                return Err(error("Graph Studio is still working on the last request"));
            }
            let mut child = Command::new(command)
                .args(ask_arguments(model, system, prompt))
                .current_dir(self.workspace())
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()?;
            let stdout = child.stdout.take().ok_or_else(|| error("answer pipe is unavailable"))?;
            let stderr = child.stderr.take().ok_or_else(|| error("diagnostic pipe is unavailable"))?;
            let child = Arc::new(Mutex::new(child));
            *asking = Some(Arc::clone(&child));
            (child, thread::spawn(move || read_pipe(stdout)), thread::spawn(move || read_pipe(stderr)))
        };
        let status = wait_for_exit(&child);
        // `cancel_ask` takes the child, so finding another or none means the person stopped this one.
        let cancelled = self
            .asking
            .lock()
            .expect("ask lock poisoned")
            .take_if(|current| Arc::ptr_eq(current, &child))
            .is_none();
        let status = status?;
        let stdout = stdout_reader.join().map_err(|_| error("answer reader failed"))??;
        let stderr = stderr_reader.join().map_err(|_| error("diagnostic reader failed"))??;
        if cancelled {
            return Ok(json!({ "cancelled": true, "reply": "" }));
        }
        if !status.success() {
            let detail = String::from_utf8_lossy(&stderr);
            let reason = detail.lines().rev().find(|line| !line.trim().is_empty()).unwrap_or("no details");
            return Err(error(format!("the text model could not answer: {}", reason.trim())));
        }
        Ok(json!({ "cancelled": false, "reply": String::from_utf8_lossy(&stdout) }))
    }

    pub fn cancel_ask(&self) -> StudioResult<Value> {
        let child = self.asking.lock().expect("ask lock poisoned").take();
        if let Some(child) = &child {
            child.lock().expect("child process lock poisoned").kill()?;
        }
        Ok(json!({ "cancelled": child.is_some() }))
    }
}

fn wait_for_exit(child: &Mutex<Child>) -> StudioResult<std::process::ExitStatus> {
    loop {
        if let Some(status) = child.lock().expect("child process lock poisoned").try_wait()? {
            return Ok(status);
        }
        thread::sleep(Duration::from_millis(50));
    }
}
