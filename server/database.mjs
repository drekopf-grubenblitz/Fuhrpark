import {DatabaseSync} from "node:sqlite";
import {mkdirSync, readFileSync, readdirSync} from "node:fs";
import {join} from "node:path";

function transaction(database, action) {
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = action();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function openDatabase(directory) {
  mkdirSync(directory,{recursive:true,mode:0o700});
  const database = new DatabaseSync(join(directory,"fuhrpark.sqlite"));
  database.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
  database.exec("CREATE TABLE IF NOT EXISTS fleet_schema_migrations (filename TEXT PRIMARY KEY NOT NULL)");
  const migrations = new URL("../drizzle/",import.meta.url);
  transaction(database,()=>{
    const known = new Set(database.prepare("SELECT filename FROM fleet_schema_migrations").all().map(row=>row.filename));
    for (const name of readdirSync(migrations).filter(name=>/^\d{4}_.+\.sql$/.test(name)).sort()) {
      if (known.has(name)) continue;
      database.exec(readFileSync(new URL(name,migrations),"utf8"));
      database.prepare("INSERT INTO fleet_schema_migrations(filename) VALUES (?)").run(name);
    }
  });
  return database;
}

// Bestehende Abfragen aus der Anwendung laufen mit derselben Transaktionslogik weiter.
export function applicationDatabase(database) {
  function prepare(sql) {
    const statement = database.prepare(sql);
    function bound(values) {
      return {
        all:()=>({results:statement.all(...values)}),
        first:()=>statement.get(...values) ?? null,
        run:()=>({meta:{changes:Number(statement.run(...values).changes)}}),
        executeBatch:()=>statement.columns().length
          ? {results:statement.all(...values)}
          : {meta:{changes:Number(statement.run(...values).changes)}}
      };
    }
    return {...bound([]),bind:(...args)=>bound(args.map(value=>value === undefined ? null : value))};
  }
  return {prepare,batch:statements=>transaction(database,()=>statements.map(item=>item.executeBatch()))};
}
