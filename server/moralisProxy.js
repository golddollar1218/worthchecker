const { loadMoralisKeys } = require("./moralisKeys");
const { proxyToMoralis, parseMoralisRequestUrl } = require("./moralisProxyHandler");

function mountMoralisProxy(app) {
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      moralisKeys: loadMoralisKeys().length,
    });
  });

  app.use("/api/moralis", async (req, res) => {
    try {
      const { moralisPath, queryString } = parseMoralisRequestUrl(req.originalUrl);
      const result = await proxyToMoralis(moralisPath, queryString, req.method);
      res.status(result.status);
      res.set("content-type", result.contentType);
      res.send(result.body);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });
}

module.exports = { mountMoralisProxy };
