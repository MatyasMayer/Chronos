#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/4659e9621849757eb844c0c2b0a427cab9dc69ba58b56cc0ce4a08de09cb5559/contract';
import endContract from '../../snapshots/4659e9621849757eb844c0c2b0a427cab9dc69ba58b56cc0ce4a08de09cb5559/contract.json' with { type: 'json' };
import { readFileSync } from 'node:fs';
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
  rawSql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createTable({
        schema: 'public',
        table: 'applied_mutation',
        columns: [
          col('at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('mutation_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'subject',
        columns: [
          col('clocks', 'jsonb', {
            notNull: true,
            default: lit({}),
            codecRef: { codecId: 'pg/jsonb@1' },
          }),
          col('deleted', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('seq', 'int8', {
            notNull: true,
            default: lit('0'),
            codecRef: { codecId: 'pg/int8@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'sync_state',
        columns: [
          col('epoch', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('id', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('seq', 'int8', {
            notNull: true,
            default: lit('0'),
            codecRef: { codecId: 'pg/int8@1' },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'task',
        columns: [
          col('clocks', 'jsonb', {
            notNull: true,
            default: lit({}),
            codecRef: { codecId: 'pg/jsonb@1' },
          }),
          col('deleted', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('done', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('due', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('external_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('seq', 'int8', {
            notNull: true,
            default: lit('0'),
            codecRef: { codecId: 'pg/int8@1' },
          }),
          col('subject_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'applied_mutation',
        constraint: 'applied_mutation_mutation_id_key',
        columns: ['mutation_id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'task',
        constraint: 'task_external_id_key',
        columns: ['external_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'subject',
        index: 'subject_seq_idx_25c59fb2',
        columns: ['seq'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'task',
        index: 'task_seq_idx_25c59fb2',
        columns: ['seq'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'task',
        index: 'task_subject_id_idx_89a59b1c',
        columns: ['subject_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'task',
        foreignKey: {
          name: 'task_subject_id_fkey',
          columns: ['subject_id'],
          references: { schema: 'public', table: 'subject', columns: ['id'] },
        },
      }),
      rawSql({
        id: 'sync.counter',
        label: 'Counter row, lock_sync(), stamp_seq() and triggers',
        operationClass: 'additive',
        target: { id: 'postgres' },
        precheck: [{ description: 'no stamp_seq yet', sql: "SELECT to_regproc('public.stamp_seq') IS NULL" }],
        execute: [{ description: 'create them', sql: readFileSync(new URL('../../sync.sql', import.meta.url), 'utf8') }],
        postcheck: [{ description: 'triggers exist', sql: "SELECT count(*) = 2 FROM pg_trigger WHERE tgname IN ('task_stamp','subject_stamp')" }],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
