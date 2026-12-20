// The debug server, run by Node as it is: `npm run serve` after `npm run build`, or the Docker image. It serves the page
// of `ARC_PAGE_DIR` (`dist` unless set) on `HOST`:`PORT` (`0.0.0.0:8000` unless set). With `ARC_TRACE_FILE` set, the
// page in debug mode (`?debug`) appends its Bluetooth trace to that file.
import { resolve } from "node:path";
import { createDebugServer } from "./debug-server.ts";

const host = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? "8000");
const pageDir = resolve(process.env.ARC_PAGE_DIR ?? "dist");
const traceFile = process.env.ARC_TRACE_FILE ? resolve(process.env.ARC_TRACE_FILE) : undefined;

const server = createDebugServer({ pageDir, traceFile });
server.listen(port, host, () => {
  console.log(`ARC Pro Tuner on http://${host}:${port}/, page from ${pageDir}`);
  console.log(traceFile ? `Bluetooth trace in ${traceFile}` : "No Bluetooth trace: ARC_TRACE_FILE is not set");
});

// Node as the container's first process stops on no signal by itself.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeAllConnections();
  });
}
