// A small stand-in for Cloudflare D1 on top of node:sqlite, so the worker's real
// SQL runs in tests. Covers only what the worker uses: prepare, bind, first,
// all, run and batch. batch runs its statements in one transaction, as D1 does.

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const returnsRows = sql => /^\s*select\b/i.test(sql) || /\breturning\b/i.test(sql);

class Statement {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...params) { return new Statement(this.db, this.sql, params); }
  exec() {
    const st = this.db.prepare(this.sql);
    if (returnsRows(this.sql)) {
      const results = st.all(...this.params).map(r => Object.assign({}, r));
      return { success: true, results, meta: { changes: results.length } };
    }
    const r = st.run(...this.params);
    return { success: true, results: [], meta: { changes: Number(r.changes) } };
  }
  async first() { const r = this.exec().results; return r.length ? r[0] : null; }
  async all() { return this.exec(); }
  async run() { return this.exec(); }
}

export class FakeD1 {
  // migrations: one path or a list, applied in order (as wrangler applies them).
  constructor(migrations) {
    this.db = new DatabaseSync(':memory:');
    this.migrate(migrations);
  }
  migrate(migrations) {
    for (const p of [].concat(migrations || [])) this.db.exec(readFileSync(p, 'utf8'));
  }
  prepare(sql) { return new Statement(this.db, sql); }
  async batch(statements) {
    this.db.exec('BEGIN');
    try {
      const out = statements.map(s => s.exec());
      this.db.exec('COMMIT');
      return out;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  // Test helpers, not part of the D1 API.
  rows(sql, ...params) { return this.db.prepare(sql).all(...params).map(r => Object.assign({}, r)); }
}
