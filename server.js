const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");

const assets = new Set(["index.html", "problems.js", "examples.js", "training-data.js", "trained-model.js", "semantic.js", "matcher.js", "notebook.js", "app.js", "styles.css"]);
const contentTypes = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
const server = http.createServer(async (req, res) => {
  const pathname = (req.url || "/").split("?")[0];
  const asset = pathname === "/" ? "index.html" : pathname.slice(1);
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  if (!assets.has(asset)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(path.join(__dirname, asset));
    res.writeHead(200, {
      "Content-Type": contentTypes[path.extname(asset)] + "; charset=utf-8",
      "Content-Length": body.length,
      "Cache-Control": "no-cache"
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(500).end("Could not read the app file.");
  }
});
server.on("error", err => {
  console.error("Could not start PracticeMatch:", err.message);
  process.exitCode = 1;
});
server.listen(Number(process.env.PORT ?? 4173), "127.0.0.1", () => {
  console.log("PracticeMatch is running at http://127.0.0.1:" + server.address().port);
});
