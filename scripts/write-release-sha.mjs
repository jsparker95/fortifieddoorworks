import { writeFileSync } from 'node:fs';

if (process.env.VERCEL_ENV === 'production') {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA;
  if (!/^[a-f0-9]{40}$/.test(sha ?? '')) {
    throw new Error('Missing VERCEL_GIT_COMMIT_SHA on the production Git deployment');
  }
  writeFileSync('public/release-sha.txt', `${sha}\n`);
}
