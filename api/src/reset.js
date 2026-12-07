// npm run reset — wipe the data file and start over from the seed.
const fs = require("fs");
const { DB_FILE } = require("./db");

if (fs.existsSync(DB_FILE)) fs.unlinkSync(DB_FILE);
require("./db").db();
console.log(`Reseeded ${DB_FILE}`);
