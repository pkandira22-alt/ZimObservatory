import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import path from 'node:path';

export function readDurabilityHistory(cachePath) {
  if (!existsSync(cachePath)) return [];
  try {
    const records = JSON.parse(readFileSync(cachePath, 'utf8'));
    if (!Array.isArray(records)) throw new Error('Expected an array of daily durability records');
    return records;
  } catch (error) {
    throw new Error(`Cannot read durability cache: ${error.message}`, { cause: error });
  }
}

export function previousDurabilityBase(records, date) {
  const previous = records.filter(row => typeof row?.date === 'string' && row.date < date &&
    Number.isFinite(row?.durability?.basePhi))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return previous?.durability?.basePhi ?? null;
}

export function writeDurabilityHistory(cachePath, records, record) {
  const next = records.filter(row => row?.date !== record.date);
  next.push(record);
  next.sort((a, b) => a.date.localeCompare(b.date));
  try {
    mkdirSync(path.dirname(cachePath), { recursive: true });
    const temporaryPath = `${cachePath}.tmp`;
    writeFileSync(temporaryPath, JSON.stringify(next.slice(-730), null, 2) + '\n', 'utf8');
    renameSync(temporaryPath, cachePath);
  } catch (error) {
    throw new Error(`Cannot persist durability cache: ${error.message}`, { cause: error });
  }
}
