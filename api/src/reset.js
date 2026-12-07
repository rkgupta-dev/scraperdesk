// npm run reset — wipe the data (the file, or every MySQL table) and start over from the seed.
const { wipe, init, close, storage } = require("./db");

(async () => {
  await wipe();
  await init();
  await close();
  const s = storage();
  console.log(`Reseeded ${s.kind} ${s.where}`);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
