import { execSync } from 'node:child_process';
import { config } from 'dotenv';

export default function setup() {
  config({ path: '.env.test', quiet: true, override: true });
  execSync('npx prisma migrate deploy', { stdio: 'ignore', env: process.env });
}
