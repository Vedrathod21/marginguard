import fs from "node:fs";
import path from "node:path";
import app from "./src/app.js";

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const IS_PROD = process.env.NODE_ENV === "production";

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const clientDist = path.join(process.cwd(), "dist", "client");
    if (fs.existsSync(clientDist)) {
      const { default: express } = await import("express");
      app.use(express.static(clientDist));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(clientDist, "index.html"));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`MarginGuard Enterprise running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start MarginGuard server:", err);
  process.exit(1);
});
