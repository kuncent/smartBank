import { createApp } from "./app";

const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);
const host = process.env.API_HOST ?? "0.0.0.0";

const app = await createApp();
await app.listen({ port, host });
console.log(`SmartBank API listening on http://${host}:${port}`);
