const fs = require("fs");
const path = require("path");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "components", "Purchase.jsx"), "utf8");
const keys = [...new Set([...source.matchAll(/"(eyJ[^"]+)"/g)].map((m) => m[1]))];
fs.writeFileSync(path.join(__dirname, "..", "moralis.keys.txt"), `${keys.join("\n")}\n`);
console.log(`Extracted ${keys.length} keys to moralis.keys.txt`);
