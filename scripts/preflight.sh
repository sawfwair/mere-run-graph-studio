#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# The complexity gate runs Clippy, which links the pinned Sparkle framework on macOS.
pnpm sparkle:prepare
node --test scripts/*.test.mjs
pnpm lint
./scripts/complexity.sh --quiet
pnpm web:check
pnpm harness:check
pnpm web:test
# Skips itself where mere.run is not installed, such as on CI.
pnpm engine:check
pnpm cloud:check
pnpm cloud:test
pnpm harness:shoot
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
