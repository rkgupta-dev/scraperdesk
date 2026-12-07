// npm run superadmin -- <employeeId> <password> [name]
// Creates a super admin (no org; manages every org), or resets its password.
const { db, init, save, close, nextId, now } = require("./db");
const { hashPassword } = require("./auth");

const [employeeId, password, ...nameParts] = process.argv.slice(2);
if (!employeeId || !password) {
  console.error("Usage: npm run superadmin -- <email or username> <password> [name]");
  process.exit(1);
}
if (password.length < 6) {
  console.error("Password needs at least 6 characters.");
  process.exit(1);
}

const fail = () => {
  process.exitCode = 1;
};

async function main() {
  const same = (a) => a.employeeId.toLowerCase() === employeeId.toLowerCase();
  const existing = db().agents.find((a) => same(a) && a.role === "SUPER_ADMIN");
  if (existing) {
    existing.passwordHash = hashPassword(password);
    existing.status = 1;
    await save();
    console.log(`Reset the password of super admin ${existing.employeeId}.`);
  } else if (db().agents.some(same)) {
    // Super admins sign in through any org, so their IDs must be unique everywhere.
    console.error(`${employeeId} is already used by an org agent; pick another login.`);
    return fail();
  } else {
    db().agents.push({
      id: nextId("agents"),
      orgId: null,
      name: nameParts.join(" ") || "Super Admin",
      employeeId,
      email: null,
      mobile: null,
      role: "SUPER_ADMIN",
      status: 1,
      passwordHash: hashPassword(password),
      createdAt: now(),
    });
    await save();
    console.log(`Created super admin ${employeeId}.`);
  }
}

init()
  .then(main)
  .then(close)
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
