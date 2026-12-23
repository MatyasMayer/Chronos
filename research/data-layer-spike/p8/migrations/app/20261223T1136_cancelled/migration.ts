#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/2b6e45fce6f3fcdc0146e4a5a0a72d21bede59b3e686fab9917bf460c49b4c8d/contract';
import endContract from '../../snapshots/2b6e45fce6f3fcdc0146e4a5a0a72d21bede59b3e686fab9917bf460c49b4c8d/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/4659e9621849757eb844c0c2b0a427cab9dc69ba58b56cc0ce4a08de09cb5559/contract';
import startContract from '../../snapshots/4659e9621849757eb844c0c2b0a427cab9dc69ba58b56cc0ce4a08de09cb5559/contract.json' with { type: 'json' };
import { readFileSync } from 'node:fs';
import { Migration, MigrationCLI, col, lit, rawSql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'task',
        column: col('cancelled', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      rawSql({ id: 'sync.no-delete', label: 'Refuse hard deletes', operationClass: 'additive', target: { id: 'postgres' },
        precheck: [{ description: 'absent', sql: "SELECT to_regproc('public.refuse_delete') IS NULL" }],
        execute: [{ description: 'create', sql: readFileSync(new URL('../../no-delete.sql', import.meta.url), 'utf8') }],
        postcheck: [{ description: 'present', sql: "SELECT to_regproc('public.refuse_delete') IS NOT NULL" }] }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
