#!/usr/bin/env bash
set -euo pipefail

npm audit --audit-level=high
npm test
npm run typecheck
NEXT_PUBLIC_SUPABASE_URL=https://ci-placeholder.supabase.co \
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=ci-placeholder-publishable-key \
  npm run build
npm run verify:pdf-runtime
