const { proxyToMoralis, parseMoralisRequestUrl } = require("../server/moralisProxyHandler");

function resolveMoralisTarget(req) {
  const url = req.url || "";
  if (url.startsWith("/api/moralis")) {
    return parseMoralisRequestUrl(url);
  }

  const segments = req.query.path;
  const moralisPath = `/${Array.isArray(segments) ? segments.join("/") : segments || ""}`;
  const { path, ...restQuery } = req.query;
  const queryString = new URLSearchParams(
    Object.entries(restQuery).flatMap(([key, value]) =>
      Array.isArray(value) ? value.map((item) => [key, String(item)]) : [[key, String(value)]]
    )
  ).toString();

  return { moralisPath, queryString };
}

module.exports = async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { moralisPath, queryString } = resolveMoralisTarget(req);
    const result = await proxyToMoralis(moralisPath, queryString, req.method);
    res.status(result.status);
    res.setHeader("content-type", result.contentType);
    res.send(result.body);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
