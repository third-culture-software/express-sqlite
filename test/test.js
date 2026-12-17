const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { promisify } = require('node:util');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const session = require('express-session');
const SQLiteStore = require('../lib/express-sqlite')(session);

/** Promisify the callback-style Store methods we exercise. */
function promisifyStore(store) {
  return {
    set: promisify(store.set.bind(store)),
    get: promisify(store.get.bind(store)),
    touch: promisify(store.touch.bind(store)),
    all: promisify(store.all.bind(store)),
    length: promisify(store.length.bind(store)),
    clear: promisify(store.clear.bind(store)),
    destroy: promisify(store.destroy.bind(store)),
  };
}

describe('express-sqlite basic test suite', () => {
  let store;
  let s;

  before(() => {
    store = new SQLiteStore({ db: ':memory:' });
    s = promisifyStore(store);
  });

  after(() => {
    store.close();
  });

  it('should save a new session record', async () => {
    await assert.doesNotReject(
      s.set('1111222233334444', {
        cookie: { maxAge: 2000 },
        name: 'sample name',
      })
    );
  });

  it('should retrieve an active session', async () => {
    const sess = await s.get('1111222233334444');

    assert.deepEqual(sess, {
      cookie: { maxAge: 2000 },
      name: 'sample name',
    });
  });

  it('should gracefully handle retrieving an unknown session', async () => {
    const result = await s.get('hope-and-change');

    // express-session accepts null or undefined for "not found"
    assert.equal(result, null);
  });

  it('should only contain one session', async () => {
    assert.equal(await s.length(), 1);
  });

  it('should list all active sessions', async () => {
    const all = await s.all();

    assert.equal(all.length, 1);
    assert.equal(all[0].name, 'sample name');
  });

  it('should save a second session record', async () => {
    await assert.doesNotReject(
      s.set('4444333322221111', {
        cookie: { maxAge: 2000 },
        name: 'Another!',
      })
    );
  });

  it('should contain two sessions', async () => {
    assert.equal(await s.length(), 2);
  });

  it('should not return expired sessions', async () => {
    await s.set('expired-one', {
      cookie: { expires: new Date(Date.now() - 1000).toISOString() },
    });

    assert.equal(await s.get('expired-one'), null);
    assert.equal(await s.length(), 2); // two sessions now
  });

  it('should extend expiry when touched', async () => {
    const later = Date.now() + 3600 * 1000;
    await s.set('touch-me', {
      cookie: { expires: new Date(Date.now() + 1000).toISOString() },
    });

    await s.touch('touch-me', { cookie: { expires: new Date(later) } });

    // manually check  that the expiry was updated in the database
    const row = store.db
      .prepare('SELECT expired FROM sessions WHERE sid = ?')
      .get('touch-me');

    assert.equal(row.expired, later);
  });

  it('should clear all session records', async () => {
    await s.clear();

    assert.equal(await s.length(), 0);
  });

  it('should destroy a session', async () => {
    await s.set('555666777', {
      cookie: { maxAge: 1000 },
      name: 'Rob Dobilina',
    });
    assert.equal(await s.length(), 1);

    await s.destroy('555666777');

    assert.equal(await s.length(), 0);
  });
});

describe('express-sqlite filename-based db option (legacy usage)', () => {
  let dir;
  let store;
  let s;

  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'express-sqlite-'));
    store = new SQLiteStore({ db: 'sessions-test.db', dir });
    s = promisifyStore(store);
  });

  after(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('should create the database file on disk', () => {
    assert.ok(fs.existsSync(path.join(dir, 'sessions-test.db')));
  });

  it('should save a new session record', async () => {
    await assert.doesNotReject(
      s.set('1111222233334444', {
        cookie: { maxAge: 2000 },
        name: 'sample name',
      })
    );
  });

  it('should retrieve an active session', async () => {
    const sess = await s.get('1111222233334444');

    assert.deepEqual(sess, {
      cookie: { maxAge: 2000 },
      name: 'sample name',
    });
  });

  it('should destroy a session', async () => {
    await s.destroy('1111222233334444');

    assert.equal(await s.length(), 0);
  });
});
