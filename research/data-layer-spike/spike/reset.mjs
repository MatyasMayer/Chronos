import pg from 'pg'; const c=new pg.Client('postgres://chronos:chronos@127.0.0.1:54866/postgres');await c.connect();
for (const d of process.argv.slice(2)) { await c.query(`drop database if exists ${d} with (force)`); await c.query('create database '+d); } await c.end()
