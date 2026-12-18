import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { parseEnv } from 'node:util';

const args = process.argv.slice(2);
const dryRun = args.length === 1 && args[0] === '--dry-run';
const site = 'https://www.scidrawer.com';

function stop(message) {
  console.error(message);
  process.exit(1);
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error) stop(`无法运行 ${command}，请先执行 pnpm install。`);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (args.length && !dryRun) stop('用法为 pnpm run cf:deploy [--dry-run]');
if (process.env.CI || process.env.WORKERS_CI || process.env.CF_PAGES) {
  stop('此项目只允许在本地手动发布。');
}
if (!dryRun && !process.stdin.isTTY) stop('请在本地终端中确认发布。');
if (!existsSync('.env.production') || !existsSync('wrangler.jsonc')) {
  stop('缺少本机的 .env.production 或 wrangler.jsonc，已停止发布。');
}

const env = parseEnv(readFileSync('.env.production', 'utf8'));
if (
  env.VITE_APP_URL !== site ||
  env.VITE_SITE_URL !== site ||
  env.DATABASE_PROVIDER !== 'd1'
) {
  stop('请检查 .env.production 中的正式站网址与 D1 配置。');
}

if (!dryRun) {
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const answer = await prompt.question(
    `即将发布本地文件（含未提交的修改）到 ${site}，确认发布？[y/N] `
  );
  prompt.close();
  if (!/^y(es)?$/i.test(answer.trim())) {
    console.log('已取消，线上版本未变。');
    process.exit(0);
  }
}

process.env.NODE_ENV = 'production';
for (const [key, value] of Object.entries(env)) {
  if (key.startsWith('VITE_') || key === 'DATABASE_PROVIDER')
    process.env[key] = value;
}
run('pnpm', ['run', 'cf:build']);

// Check the exact generated config we pass to Wrangler, including the D1 binding.
const configPath = '.output/server/wrangler.json';
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const db = config.d1_databases?.find((entry) => entry.binding === 'DB');
if (
  config.name !== 'scidrawer' ||
  config.vars?.VITE_APP_URL !== site ||
  config.vars?.VITE_SITE_URL !== site ||
  config.vars?.DATABASE_PROVIDER !== 'd1' ||
  db?.database_name !== 'scidrawer-db' ||
  !db.database_id ||
  !config.routes?.some((route) => route.pattern === 'www.scidrawer.com/*')
) {
  stop('生成的 Worker、域名或 D1 绑定与正式站不符，已停止发布。');
}
if (
  !readFileSync('.output/public/.assetsignore', 'utf8')
    .split(/\r?\n/)
    .includes('/uploads/')
) {
  stop('静态资源未排除本地上传目录，已停止发布。');
}
run('wrangler', ['deploy', '--config', configPath, ...args]);
console.log(dryRun ? '预检通过，未发布。' : `发布成功，请访问 ${site}`);
