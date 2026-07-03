const { loadMoralisKeys } = require("../server/moralisKeys");

module.exports = async (_req, res) => {
  res.status(200).json({
    ok: true,
    moralisKeys: loadMoralisKeys().length,
  });
};
