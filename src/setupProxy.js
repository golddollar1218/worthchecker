const { mountMoralisProxy } = require("../server/moralisProxy");

module.exports = function setupDevProxy(app) {
  mountMoralisProxy(app);
};
