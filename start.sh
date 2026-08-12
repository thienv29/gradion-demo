#!/usr/bin/env bash
set -euo pipefail
CI=true pnpm install --ignore-scripts --no-frozen-lockfile
pnpm dev
