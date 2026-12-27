// Offline next/font fixture using the site's own typeface.
module.exports = new Proxy({}, {
  get: (_, url) => {
    const family = new URL(url).searchParams.get("family").split(":")[0];
    return "/* latin */\n@font-face {font-family: '" + family +
      "';font-style: normal;font-weight: 100 900;src: url(" + process.cwd() +
      "/public/fonts/Geist-Regular.ttf) format('truetype');}";
  },
});
