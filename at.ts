import { spawn, which } from "bun";
import { encode as encodeMacro } from "../src/pap.ts" with { type: 'macro' };
import { mergeHelp } from "../src/help.ts" with { type: 'macro' };
import { encode } from "../src/pap.ts";

const papHelp = encodeMacro(mergeHelp({
  usage: "at <time> [options]",
  command_desc: "Execute commands at a later time",
  flag: ["-f", "-o", "--pm2-name", "--pm2-keep", "--ascii"],
  desc: [
    "Read command from file",
    "Redirect output to file",
    "Manage job via PM2",
    "Keep PM2 process after execution",
    "Display formatted output"
  ]
}));

export function help(decoder?: (pap: string) => void) {
  if (decoder) decoder(papHelp);
  else process.stdout.write(papHelp + '\n');
}

function parseTime(str: string): Date | null {
  str = str.toLowerCase().trim();
  const now = new Date();

  const relativeMatch = str.match(/^now\s*\+\s*(\d+)\s*(s|second|detik|m|minute|menit|h|hour|jam|d|day|hari)s?$/);
  if (relativeMatch) {
    const amount = parseInt(relativeMatch[1]);
    const unit = relativeMatch[2];
    const date = new Date(now);
    if (unit === "second" || unit === "detik" || unit === "s") date.setSeconds(date.getSeconds() + amount);
    else if (unit === "minute" || unit === "menit" || unit === "m") date.setMinutes(date.getMinutes() + amount);
    else if (unit === "hour" || unit === "jam" || unit === "h") date.setHours(date.getHours() + amount);
    else if (unit === "day" || unit === "hari" || unit === "d") date.setDate(date.getDate() + amount);
    return date;
  }

  const timeMatch = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (timeMatch) {
    const hours = parseInt(timeMatch[1]);
    const minutes = parseInt(timeMatch[2]);
    const seconds = timeMatch[3] ? parseInt(timeMatch[3]) : 0;
    const date = new Date(now);
    date.setHours(hours, minutes, seconds, 0);
    if (date.getTime() <= now.getTime()) date.setDate(date.getDate() + 1);
    return date;
  }

  if (str === "now") return now;
  return null;
}

export async function run(args: string[], decoder?: (pap: string) => void) {
  const isHumanHelp = args.includes('--h') || args.includes('--ha') || args.includes('--ah') || args.includes('-hasci') || args.includes('-hascii') || args.includes('--hasci') || args.includes('--hascii');

  if (args.includes('--help') || args.includes('-h') || isHumanHelp) {
    if (isHumanHelp && !decoder) {
      const { mark0ToAscii } = await import('../.internal/pakakas-konsep/markzero-ascii.ts');
      help(mark0ToAscii);
    } else {
      help(decoder);
    }
    return;
  }

  // Internal execution mode
  if (args[0] === "--exec") {
    const delay = parseInt(args[1]);
    const command = args[2];
    const outputFile = args[3] !== "null" ? args[3] : null;
    const pm2Name = args[4] !== "null" ? args[4] : null;
    const pm2Keep = args[5] === "true";

    if (delay > 0) await new Promise(r => setTimeout(r, delay));

    const shell = process.platform === "win32" ? "cmd.exe" : "sh";
    const shellArgs = process.platform === "win32" ? ["/c", command] : ["-c", command];
    const spawnOptions: any = { stdout: "inherit", stderr: "inherit" };

    if (outputFile) {
      const out = Bun.file(outputFile);
      spawnOptions.stdout = out;
      spawnOptions.stderr = out;
    }

    const proc = spawn([shell, ...shellArgs], spawnOptions);
    await proc.exited;

    if (pm2Name && !pm2Keep) {
      const pm2Path = which("pm2");
      if (pm2Path) spawn([pm2Path, "delete", pm2Name], { detached: true }).unref();
    }
    process.exit(0);
  }

  let timeStr = "";
  let inputFile: string | null = null;
  let outputFile: string | null = null;
  let pm2Name: string | null = null;
  let pm2Keep = false;
  const isAscii = args.includes("--ascii") || args.includes("--a") || isHumanHelp;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "-f" && args[i + 1]) inputFile = args[++i];
    else if (args[i] === "-o" && args[i + 1]) outputFile = args[++i];
    else if (args[i] === "--pm2-name" && args[i + 1]) pm2Name = args[++i];
    else if (args[i] === "--pm2-keep") pm2Keep = true;
    else if (args[i] !== "--ascii" && args[i] !== "--a") timeStr += (timeStr ? " " : "") + args[i];
  }

  let targetDate = parseTime(timeStr);
  if (!targetDate) {
    if (timeStr) console.error("Invalid time format.");
    help();
    return;
  }

  const now = new Date();
  let delay = targetDate.getTime() - now.getTime();
  if (delay < 0) {
    console.error("Target time is in the past.");
    process.exit(1);
  }

  let command = inputFile ? await Bun.file(inputFile).text() : await Bun.stdin.text();
  if (!command.trim()) {
    console.error("No command provided.");
    process.exit(1);
  }

  const execArgs = [
    "run", import.meta.path, "--exec",
    delay.toString(),
    command,
    outputFile || "null",
    pm2Name || "null",
    pm2Keep.toString()
  ];

  const result: any = {
    time: targetDate.toLocaleString(),
    command: command.trim()
  };

  if (pm2Name) {
    const pm2Path = which("pm2");
    if (!pm2Path) {
      console.error("PM2 not found in PATH.");
      process.exit(1);
    }
    const nullFile = process.platform === "win32" ? "NUL" : "/dev/null";
    const outLog = outputFile || nullFile;
    const proc = spawn([pm2Path, "start", "bun", "--name", pm2Name, "--no-autorestart", "--output", outLog, "--error", outLog, "--", ...execArgs], { stdout: "ignore", stderr: "inherit" });
    await proc.exited;
    result.manager = "PM2";
    result.job_name = pm2Name;
  } else {
    const proc = spawn(["bun", ...execArgs], { detached: true, stdout: "ignore", stderr: "ignore", stdin: "ignore" });
    proc.unref();
    result.manager = "detached";
    result.pid = proc.pid;
  }

  if (outputFile) result.output = outputFile;

  if (isAscii && !decoder) {
    console.table([result]);
  } else {
    const papData = encode([ [result] ]);
    if (decoder) {
      decoder(papData);
    } else {
      process.stdout.write(papData + '\n');
    }
  }
}

if (import.meta.main) {
  run(process.argv.slice(2));
}
