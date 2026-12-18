// plantuml-proxy (takker99) の Node 版移植。
// 元の Deno 版 api/plantuml.ts と同じ挙動: ?type=svg|png&url=<テキストURL> で
// PlantUML 公式サーバーの画像 URL へ 301 リダイレクトする。ETag は本文の md5。
const crypto = require("crypto");
const zlib = require("zlib");

function encode6bit(b) {
  if (b < 10) return String.fromCharCode(48 + b);
  b -= 10;
  if (b < 26) return String.fromCharCode(65 + b);
  b -= 26;
  if (b < 26) return String.fromCharCode(97 + b);
  b -= 26;
  if (b === 0) return "-";
  if (b === 1) return "_";
  return "?";
}
function append3bytes(b1, b2, b3) {
  const c1 = b1 >> 2;
  const c2 = ((b1 & 0x3) << 4) | (b2 >> 4);
  const c3 = ((b2 & 0xf) << 2) | (b3 >> 6);
  const c4 = b3 & 0x3f;
  return encode6bit(c1 & 0x3f) + encode6bit(c2 & 0x3f) +
    encode6bit(c3 & 0x3f) + encode6bit(c4 & 0x3f);
}
function encode64(data) {
  let r = "";
  for (let i = 0; i < data.length; i += 3) {
    if (i + 2 === data.length) r += append3bytes(data[i], data[i + 1], 0);
    else if (i + 1 === data.length) r += append3bytes(data[i], 0, 0);
    else r += append3bytes(data[i], data[i + 1], data[i + 2]);
  }
  return r;
}
function toPlantUMLURL(uml, imageType) {
  const deflated = zlib.deflateRawSync(Buffer.from(uml, "utf8"), { level: 9 });
  return `https://www.plantuml.com/plantuml/${imageType}/${encode64(deflated)}`;
}

module.exports = async (req, res) => {
  const url = new URL(req.url, `https://${req.headers.host}`);
  const plantumlURL = url.searchParams.get("url");
  if (!plantumlURL) return res.status(400).send("No plantuml URL found.");
  const imageType = url.searchParams.get("type");
  if (!imageType) return res.status(400).send("No image type is specified.");
  if (imageType !== "png" && imageType !== "svg") {
    return res.status(400).send("Image type must be 'png' or 'svg'.");
  }
  try {
    const response = await fetch(plantumlURL);
    if (!response.ok) throw new Error("Text response is not OK");
    const text = await response.text();
    if (!text.trim()) throw new Error("Text is empty");
    const eTag = `W/"${crypto.createHash("md5").update(text).digest("hex")}"`;
    if (eTag === req.headers["if-none-match"]) return res.status(304).end();
    res.setHeader("ETag", eTag);
    res.setHeader("Location", toPlantUMLURL(text, imageType));
    return res.status(301).end();
  } catch (e) {
    return res.status(400).send(e.message);
  }
};
