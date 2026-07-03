const { getNextMoralisKey } = require("./moralisKeys");

const MORALIS_BASE = "https://deep-index.moralis.io";

async function proxyToMoralis(moralisPath, queryString = "", method = "GET") {
  const path = moralisPath.startsWith("/") ? moralisPath : `/${moralisPath}`;
  const targetUrl = `${MORALIS_BASE}${path}${queryString ? `?${queryString}` : ""}`;

  const response = await fetch(targetUrl, {
    method,
    headers: {
      accept: "application/json",
      "X-API-Key": getNextMoralisKey(),
    },
  });

  return {
    status: response.status,
    contentType: response.headers.get("content-type") || "application/json",
    body: await response.text(),
  };
}

function parseMoralisRequestUrl(url = "") {
  const [pathname, queryString = ""] = url.split("?");
  const moralisPath = pathname.replace(/^\/api\/moralis/, "") || "/";
  return { moralisPath, queryString };
}

module.exports = {
  MORALIS_BASE,
  proxyToMoralis,
  parseMoralisRequestUrl,
};
