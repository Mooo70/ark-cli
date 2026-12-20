#!/usr/bin/env node
// 热重启中继（由控制台的 POST /api/server/restart 派生）：
// 1) 等旧控制台释放端口；2) 以脱离父进程的方式拉起新的 `ark ui`；3) 自己退出。
// 诊断日志写到项目根 .relaunch.log（失败时能查原因）。
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const port = Number(process.env.ARK_RELAUNCH_PORT || 0);
const logFile = process.env.ARK_RELAUNCH_LOG || path.join(process.cwd(), '.relaunch.log');
const log = (m) => {
  try {
    fs.appendFileSync(logFile, `${new Date().toISOString()} [${process.pid}] ${m}\n`);
  } catch {}
};

const isFree = (p) =>
  new Promise((resolve) => {
    const sock = net.createConnection({ host: '127.0.0.1', port: p });
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      try {
        sock.destroy();
      } catch {}
      resolve(v);
    };
    sock.setTimeout(400, () => finish(true));
    sock.once('connect', () => finish(false));
    sock.once('error', () => finish(true));
  });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  log(`start port=${port} cwd=${process.cwd()} exec=${process.execPath} args=${JSON.stringify(args)}`);
  try {
    if (port > 0) {
      let waited = 0;
      for (let i = 0; i < 150; i++) {
        if (await isFree(port)) break;
        waited += 100;
        await sleep(100);
      }
      log(`port ${port} free after ~${waited}ms`);
    }
  } catch (e) {
    log(`wait error: ${e && e.message}`);
  }
  let child;
  try {
    child = spawn(process.execPath, args, {
      cwd: process.cwd(),
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: process.env,
    });
    child.on('error', (e) => log(`spawn error: ${e && (e.stack || e.message)}`));
    child.on('exit', (code, signal) => log(`child ${child.pid} exit code=${code} signal=${signal}`));
    child.on('spawn', () => log(`spawned child pid=${child.pid} exec=${child.spawnfile}`));
    child.unref();
  } catch (e) {
    log(`spawn threw: ${e && (e.stack || e.message)}`);
  }
  await sleep(1200);
  log('relaunch exiting');
  process.exit(0);
})();
