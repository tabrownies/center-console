import http from "node:http";
import { handler } from "./index.mjs";

const PORT = Number(process.env.PORT ?? 8787);

function collectRequestBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

const server = http.createServer(async (request, response) => {
  try {
    const parsedUrl = new URL(
      request.url ?? "/",
      `http://localhost:${PORT}`
    );
    const queryStringParameters = {};
    for (const [key, value] of parsedUrl.searchParams.entries()) {
      queryStringParameters[key] = value;
    }

    const rawBody = await collectRequestBody(request);
    const event = {
      rawPath: parsedUrl.pathname,
      queryStringParameters,
      headers: request.headers,
      body: rawBody,
      isBase64Encoded: false,
      requestContext: {
        http: {
          method: request.method ?? "GET",
          path: parsedUrl.pathname,
        },
      },
    };

    const result = await handler(event);
    response.writeHead(result.statusCode ?? 200, result.headers ?? {});
    response.end(result.body ?? "");
  } catch (error) {
    console.error("Local API server error:", error);
    response.writeHead(500, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: "Local API server error" }));
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Center Console local API listening on http://localhost:${PORT}`);
  console.log(
    `  API_BASE_URL=${process.env.API_BASE_URL ?? "(default: https://api.centerconsole.games)"}`
  );
  console.log(
    `  WEB_APP_BASE_URL=${process.env.WEB_APP_BASE_URL ?? "(default: https://centerconsole.games)"}`
  );
  console.log(
    `  Google OAuth configured: ${Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)}`
  );
  console.log(
    `  Stripe Checkout configured: ${Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRO_PRICE_ID)}`
  );
});
