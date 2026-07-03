const express = require("express");
const path = require("path");
const { mountMoralisProxy } = require("./moralisProxy");
const { loadMoralisKeys, KEYS_FILE } = require("./moralisKeys");

require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 8080;
const BUILD_DIR = path.join(__dirname, "..", "build");

app.set("trust proxy", 1);

mountMoralisProxy(app);

app.use(express.static(BUILD_DIR, { maxAge: "1h" }));

app.get(/^\/(?!api).*/, (_req, res) => {
  res.sendFile(path.join(BUILD_DIR, "index.html"));
});

app.listen(PORT, () => {
  console.log(`RealTokenWorth running on port ${PORT}`);
  console.log(`Moralis keys: ${loadMoralisKeys().length} (${KEYS_FILE})`);
});
