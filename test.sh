#!/usr/bin/env bash
set -euo pipefail
CI=true pnpm install --ignore-scripts --no-frozen-lockfile
./node_modules/.bin/tsx --test tests/*.test.ts
