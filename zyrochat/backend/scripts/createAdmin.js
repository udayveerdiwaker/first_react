/**
 * Secure CLI Admin Provisioning & Password Reset Script
 * Creates the first administrator account in MySQL without hardcoded credentials.
 * Usage:
 *   npm --prefix backend run create-admin
 *   npm --prefix backend run reset-admin-password
 */

const path = require("path");
const readline = require("readline");
const dotenv = require("dotenv");

dotenv.config({ path: path.join(__dirname, "..", "..", ".env") });
dotenv.config({ path: path.join(__dirname, "..", ".env"), override: true });

const mysqlPool = require("../db/mysqlPool");
const authStore = require("../services/authStore");
const { hashPassword, validatePasswordStrength } = require("../utils/cryptoSecurity");

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--reset-password") {
      args.resetPassword = true;
    } else if (argv[i].startsWith("--") && i + 1 < argv.length) {
      args[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return args;
}

function ask(rl, question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

function askHidden(question) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question(question, (ans) => {
        rl.close();
        resolve(ans);
      });
      return;
    }
    const stdin = process.stdin;
    const stdout = process.stdout;
    stdout.write(question);
    stdin.resume();
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");

    let value = "";
    const onData = (ch) => {
      if (ch === "\n" || ch === "\r" || ch === "\u0004") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        stdout.write("\n");
        resolve(value);
      } else if (ch === "\u0003") {
        stdin.setRawMode(false);
        process.exit(1);
      } else if (ch === "\u007f" || ch === "\b") {
        if (value.length > 0) {
          value = value.slice(0, -1);
          stdout.write("\b \b");
        }
      } else {
        value += ch;
        stdout.write("*");
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const connected = await mysqlPool.initMysql();
  if (!connected) {
    console.error("Database server is unavailable. Please start MySQL in XAMPP and try again.");
    process.exit(1);
  }

  const args = parseArgs(process.argv.slice(2));
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  try {
    const email = (args.email || (await ask(rl, "Admin Email: "))).trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      console.error("Invalid email address.");
      process.exit(1);
    }

    const existing = await authStore.findUserByEmail(email);

    if (args.resetPassword) {
      if (!existing) {
        console.error(`No account found with email ${email}. Run 'npm --prefix backend run create-admin' to create one.`);
        process.exit(1);
      }
      rl.close();
      const password = args.password || (await askHidden("New Admin Password (min 8 chars, upper, lower, digit, symbol): "));
      const confirmPassword = args.password ? args.password : await askHidden("Confirm New Admin Password: ");
      if (password !== confirmPassword) {
        console.error("Passwords do not match.");
        process.exit(1);
      }
      const strengthError = validatePasswordStrength(password);
      if (strengthError) {
        console.error(`Weak password: ${strengthError}`);
        process.exit(1);
      }

      const passwordHash = hashPassword(password);
      await authStore.updateUserPassword(existing.id, passwordHash);
      await authStore.markEmailVerified(existing.id);
      await authStore.updateUserStatus(existing.id, "active");
      if (existing.role !== "super_admin") {
        await authStore.setUserRole(existing.id, "super_admin");
      }
      await authStore.recordSecurityAudit({
        targetUserId: existing.id,
        action: "super_admin_password_reset_cli",
        resourceType: "user",
        resourceId: existing.id,
      });
      console.log(`[Super Admin Password Reset] Password updated for ${email} (ID: ${existing.id}).`);
      return;
    }

    if (existing) {
      console.error(
        `Account ${email} already exists (ID: ${existing.id}). Existing passwords are never overwritten by create-admin.\n` +
          `To reset an administrator password, run: npm --prefix backend run reset-admin-password`
      );
      process.exit(1);
    }

    const name = (args.name || (await ask(rl, "Admin Full Name: "))).trim();
    if (!name || name.length < 2) {
      console.error("Admin full name must be at least 2 characters.");
      process.exit(1);
    }

    rl.close();
    const password = args.password || (await askHidden("Admin Password (min 8 chars, upper, lower, digit, symbol): "));
    const confirmPassword = args.password ? args.password : await askHidden("Confirm Admin Password: ");
    if (password !== confirmPassword) {
      console.error("Passwords do not match.");
      process.exit(1);
    }

    const strengthError = validatePasswordStrength(password);
    if (strengthError) {
      console.error(`Weak password: ${strengthError}`);
      process.exit(1);
    }

    const passwordHash = hashPassword(password);
    const created = await authStore.createUser({
      name,
      email,
      passwordHash,
      status: "active",
      roleName: "super_admin",
    });

    await authStore.recordSecurityAudit({
      targetUserId: created.id,
      action: "super_admin_cli_created",
      resourceType: "user",
      resourceId: created.id,
    });
    console.log(`[Super Admin Provisioned] Created active super_admin ${email} (ID: ${created.id}).`);
  } finally {
    rl.close();
    const pool = mysqlPool.getPool();
    if (pool) await pool.end();
  }
}

main().catch((err) => {
  console.error("[Admin Provisioning Error]:", err.message);
  process.exit(1);
});
