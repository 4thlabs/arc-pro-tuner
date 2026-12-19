import { defineConfig } from "orval";

export default defineConfig({
  arc: {
    // The document `cargo quoll gen` writes from `arc-api`, the api's `output` seen from `web/`.
    input: "./openapi.json",
    output: {
      target: "./src/libs/api/generated.ts",
      client: "react-query",
      httpClient: "fetch",
      override: {
        mutator: { path: "./src/libs/api/api-fetch.ts", name: "apiFetch" },
        // The hooks' data is the body, which the mutator returns, not orval's `{ data, status, headers }`.
        fetch: { includeHttpResponseReturnType: false },
        // A key per path segment, so that a prefix invalidates a whole area.
        query: { shouldSplitQueryKey: true },
      },
    },
  },
});
