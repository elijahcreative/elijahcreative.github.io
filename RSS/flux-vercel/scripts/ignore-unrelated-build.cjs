const { spawnSync } = require('node:child_process');

// Vercel skips the build only when this command exits successfully.
// Compare with the last successful deployment so a batched push cannot hide an app change.
const previous = process.env.VERCEL_GIT_PREVIOUS_SHA;
if (!/^[a-f0-9]{40}$/i.test(previous ?? '')) process.exit(1);

const diff = spawnSync('git', ['diff', '--quiet', previous, 'HEAD', '--', '.'], {
  stdio: 'inherit',
});
process.exit(diff.status === 0 ? 0 : 1);
