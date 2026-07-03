const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const buildIndex = path.join(__dirname, "..", "build", "index.html");

if (!fs.existsSync(buildIndex)) {
  console.log("Building frontend...");
  execSync("npm run build", { stdio: "inherit", cwd: path.join(__dirname, "..") });
}

require("./index");
