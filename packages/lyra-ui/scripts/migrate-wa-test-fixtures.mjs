import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMigrationContract } from './migrate-wa.mjs';
import { readCurrentCompatibilityContextSync } from './check-published-compatibility.mjs';
import { migrationContractText } from './migration-contract-projection.mjs';

export const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const migratePath = path.join(scriptDir, 'migrate-wa.mjs');
const fixtureDir = path.join(scriptDir, 'fixtures', 'migrate-wa');
export const inventory = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'inventory.json'), 'utf8'));
export const contract = buildMigrationContract(inventory);
export const checkedInventory = JSON.parse(
  fs.readFileSync(path.join(scriptDir, 'fixtures', 'component-inventory.json'), 'utf8'),
);
export const checkedCompatibilityContext = readCurrentCompatibilityContextSync(path.dirname(scriptDir), checkedInventory);
export const checkedMigrationContract = migrationContractText(path.dirname(scriptDir), {
  componentInventory: checkedInventory,
  compatibilityContext: checkedCompatibilityContext,
});

export function fixture(name) {
  return fs.readFileSync(path.join(fixtureDir, name), 'utf8');
}
