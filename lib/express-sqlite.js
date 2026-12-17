/**
 * express-sqlite
 * Copyright(c) 2026 Jonathan Niles
 * MIT Licensed
 * forked from https://github.com/rawberg/connect-sqlite3/
 */

const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

/**
 * @type {Integer}  One day in milliseconds.
 */
const ONE_DAY = 86400000;

/** Table names are interpolated into SQL, so only allow plain identifiers. */
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Return the SQLiteStore extending express-session's Store.
 *
 * @param   {object}   expressSession
 * @return  {Function}
 * @api     public
 */
module.exports = function (expressSession) {
  const Store = expressSession.session
    ? expressSession.session.Store
    : expressSession.Store;

  class SQLiteStore extends Store {
    #stmts;
    #timer = null;

    // indicates if the store is responsible for managing db connections.
    #ownsDb = false;

    constructor(options = {}) {
      super(options);

      this.table = options.table || 'sessions';
      if (!IDENTIFIER.test(this.table)) {
        throw new TypeError(`Invalid table name: ${this.table}`);
      }

      if (options.db && typeof options.db === 'object') {
        this.db = options.db;
      } else {
        const dbName = options.db || this.table;
        const isMemory = dbName.includes(':memory:');
        const dbPath = isMemory
          ? dbName
          : path.join(options.dir || '.', dbName);

        if (!isMemory && options.dir && options.createDirIfNotExists) {
          fs.mkdirSync(options.dir, { recursive: true });
        }

        this.db = new DatabaseSync(dbPath, options.sqliteOptions || {});
        this.#ownsDb = true;
      }

      this.#startup(options);

      // Emit after construction so listeners attached by the caller see it.
      process.nextTick(() => this.emit('connect'));
    }

    #startup(options) {
      const t = this.table;

      if (options.concurrentDb) {
        this.db.exec('PRAGMA journal_mode = WAL;');
      }

      this.db.exec(
        `CREATE TABLE IF NOT EXISTS ${t} (
           sid TEXT PRIMARY KEY NOT NULL,
           expired INTEGER NOT NULL,
           sess TEXT NOT NULL
         );

         CREATE INDEX IF NOT EXISTS ${t}_expired_idx ON ${t} (expired);`
      );

      this.#stmts = {
        get: this.db.prepare(`SELECT sess FROM ${t} WHERE sid = ? AND ? <= expired`),
        set: this.db.prepare(`INSERT OR REPLACE INTO ${t} (sid, expired, sess) VALUES (?, ?, ?)`),
        destroy: this.db.prepare(`DELETE FROM ${t} WHERE sid = ?`),
        all: this.db.prepare(`SELECT sess FROM ${t} WHERE ? <= expired`),
        length: this.db.prepare(`SELECT COUNT(*) AS count FROM ${t} WHERE ? <= expired`),
        clear: this.db.prepare(`DELETE FROM ${t}`),
        touch: this.db.prepare(`UPDATE ${t} SET expired = ? WHERE sid = ? AND ? <= expired`),
        cleanup: this.db.prepare(`DELETE FROM ${t} WHERE ? > expired`),
      };

      this.#cleanup();
      this.#timer = setInterval(() => this.#cleanup(), ONE_DAY);
      this.#timer.unref();
    }

    /** Remove expired sessions from the database. */
    #cleanup() {
      try {
        this.#stmts.cleanup.run(Date.now());
      } catch (err) {
        if (this.listenerCount('error')) this.emit('error', err);
      }
    }

    /** Stop the cleanup timer and close the DB if this store opened it. */
    close() {
      clearInterval(this.#timer);
      if (this.#ownsDb) {
        try { this.db.close(); }  catch { /* ignore */ }
      }
    }

    get(sid, fn) {
      let session;
      try {
        const row = this.#stmts.get.get(sid, Date.now());
        session = row ? JSON.parse(row.sess) : null;
      } catch (err) {
        return fn(err);
      }

      fn(null, session);
    }

    set(sid, sess, fn = () => {}) {
      try {
        const cookie = sess && sess.cookie;
        let expired = cookie && cookie.expires
          ? new Date(cookie.expires).getTime()
          : NaN;
        if (!Number.isFinite(expired)) {
          expired = Date.now() + (cookie && cookie.maxAge ? cookie.maxAge : ONE_DAY);
        }
        this.#stmts.set.run(sid, expired, JSON.stringify(sess));
      } catch (err) {
        return fn(err);
      }

      fn(null);
    }

    destroy(sid, fn = () => {}) {
      try {
        this.#stmts.destroy.run(sid);
      } catch (err) {
        return fn(err);
      }
      fn(null);
    }

    all(fn) {
      let sessions;
      try {
        sessions = this.#stmts.all.all(Date.now()).map((row) => JSON.parse(row.sess));
      } catch (err) {
        return fn(err);
      }
      fn(null, sessions);
    }

    length(fn) {
      let count;
      try {
        count = this.#stmts.length.get(Date.now()).count;
      } catch (err) {
        return fn(err);
      }
      fn(null, count);
    }

    clear(fn = () => {}) {
      try {
        this.#stmts.clear.run();
      } catch (err) {
        return fn(err);
      }
      fn(null);
    }

    touch(sid, sess, fn = () => {}) {
      const expires = sess && sess.cookie && sess.cookie.expires;
      if (!expires) return fn(null);

      const ts = new Date(expires).getTime();
      if (!Number.isFinite(ts)) return fn(null);

      try {
        this.#stmts.touch.run(ts, sid, Date.now());
      } catch (err) {
        return fn(err);
      }
      fn(null);
    }
  }

  return SQLiteStore;
};
