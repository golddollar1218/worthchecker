const fs = require("fs");
const path = require("path");

require("dotenv").config();

const KEYS_FILE = process.env.MORALIS_KEYS_FILE
  || path.resolve(__dirname, "..", "moralis.keys.txt");

let cachedKeys = null;

const loadKeysFromFile = () => {
  try {
    const content = fs.readFileSync(KEYS_FILE, "utf8");
    return content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
};

const loadMoralisKeys = () => {
  if (cachedKeys) return cachedKeys;

  const fromEnv = (process.env.MORALIS_API_KEYS || "")
    .split("|")
    .map((key) => key.trim())
    .filter(Boolean);

  cachedKeys = fromEnv.length > 0 ? fromEnv : loadKeysFromFile();
  return cachedKeys;
};

let keyIndex = 0;

const getNextMoralisKey = () => {
  const keys = loadMoralisKeys();
  if (keys.length === 0) {
    throw new Error("No Moralis API keys configured. Set MORALIS_API_KEYS or create moralis.keys.txt");
  }
  const key = keys[keyIndex % keys.length];
  keyIndex += 1;
  return key;
};

module.exports = {
  KEYS_FILE,
  loadMoralisKeys,
  getNextMoralisKey,
};
