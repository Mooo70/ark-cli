// 用 Node 读提示词再调 CLI，避免 shell 传中文参数丢字
// 用法：
//   node run_punch.mjs --draft            → 出 480p 样片（省钱，先验构图）
//   node run_punch.mjs                    → 只打印将发送的请求体（dry-run）
//   node run_punch.mjs --draft-from cgt-xxx -R 1080p   → 用样片 ID 出正式片
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const prompt = readFileSync("prompt_punch.txt", "utf8").trim();
const extra = process.argv.slice(2);

const isDraft = extra.includes("--draft");
const isFrom = extra.includes("--draft-from");
const args = ["bin/ark.js", "video"];

if (isFrom) {
  // 只发 draft_task 引用，提示词与素材由平台复用
  args.push(...extra);
} else {
  args.push(
    prompt,
    "--video", "output/提线玩偶/成品与后期/提线玩偶_1080p_v2.mp4",
    "--task-type", "edit",
    "--ratio", "adaptive",
    "-d", "-1",
    "--seed", process.env.ARK_SEED || "20261108"
  );
  if (isDraft) args.push("--draft");
  else if (!extra.includes("--dry-run")) args.push("-R", "1080p");
  args.push(...extra.filter((a) => a !== "--draft"));
}

const res = spawnSync(process.execPath, args, { stdio: "inherit", cwd: process.cwd() });
process.exit(res.status ?? 1);
