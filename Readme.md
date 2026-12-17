# Express SQLite

express-sqlite is native sqlite session store modeled after the TJ's connect-redis store.  It takes advantage
of `node:sqlite` available in [NodeJS 26](https://nodejs.org/api/sqlite.html).


## Installation
```sh
    $ npm install @third-culture-software/express-sqlite
```

## Options

  - `table='sessions'` Database table name
  - `db='sessionsDB'` Database file name (defaults to table name), OR an already-initialized sqlite3 database connection object
  - `dir='.'` Directory to save the `'<db>'` file in (only used when `db` is a filename)
  - `createDirIfNotExists=false` Directory `dir` is created recursively if it doesn't exist (only used when `db` is a filename)
  - `concurrentDB=false` Enables [WAL](https://www.sqlite.org/wal.html) mode (defaults to false)

`db` can be either a filename, in which case express-sqlite opens (and creates, if needed) the database itself using `node:sqlite`, or an already-initialized database connection object, in which case your application is responsible for creating and managing that connection.

## Usage
```js
  const session = require('express-session');
  const SQLiteStore = require('express-sqlite')(session);

  app.configure(() => {
    app.set('views', __dirname + '/views');
    app.set('view engine', 'ejs');
    app.use(express.bodyParser());
    app.use(express.methodOverride());
    app.use(express.cookieParser());
    app.use(session({
      store: new SQLiteStore({ db : ":memory:"}),
      // store: new SQLiteStore({ db : "./path/to/sessions.db"})
      secret: 'your secret',
      cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 } // 1 week
    }));
    app.use(app.router);
    app.use(express.static(__dirname + '/public'));
  });
```

or pass an already-initialized database connection instead of a filename.

```js
    const session = require('express-session'),
    { DatabaseSync }= require('node:sqlite'),
        SQLiteStore = require('express-sqlite')(session);

    const dbConnection = new DatabaseSync('./sessions.db');

    app.use(session({
      store: new SQLiteStore({ db: dbConnection }),
      secret: 'your secret'
    }));
```

## Test
```sh
    $ npm test
```

## License 
Please see [LICENSE](./LICENSE). 

Many thanks to the excellent work by TJ, David Feinberg, and the previous contributors to the original [connect-sqlite3](https://github.com/rawberg/connect-sqlite3).
