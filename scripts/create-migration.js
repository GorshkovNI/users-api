const fs = require('node:fs');
const path = require('node:path');

const name = process.argv[2];

if (!name) {
  console.error('Usage: npm run migrate:create -- add_something');
  process.exit(1);
}

const dir = path.join(__dirname, '..', 'src', 'database', 'migrations');
const index = String(fs.readdirSync(dir).length + 1).padStart(3, '0');
const file = path.join(dir, `${index}_${name}.ts`);

fs.writeFileSync(
  file,
  [
    "import { Kysely } from 'kysely';",
    '',
    'export async function up(db: Kysely<unknown>): Promise<void> {}',
    '',
    'export async function down(db: Kysely<unknown>): Promise<void> {}',
    '',
  ].join('\n'),
);

console.log('Created', file);
