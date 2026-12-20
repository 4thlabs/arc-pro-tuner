import { useEffect } from "react";
import { useTrace, useTraceStatus } from "#modules/debug/hooks/use-trace.ts";

/** In debug mode: that the trace runs, and its mark, on the button or on M. Nothing otherwise. */
export function TraceBadge() {
  const trace = useTrace();
  const status = useTraceStatus();

  useEffect(() => {
    if (status !== "on") return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (event.key.toLowerCase() !== "m" || event.repeat || target?.closest("input, select, textarea")) return;
      trace.mark();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [trace, status]);

  if (status === "off") return null;
  if (status === "failed") {
    return (
      <span className="trace-badge failed" title="The debug server did not take the trace: see the log">
        Trace stopped
      </span>
    );
  }
  return (
    <button
      type="button"
      className="trace-badge"
      title="Debug mode: the Bluetooth trace goes to the debug server. Mark the moment something goes wrong (M key)."
      onClick={() => trace.mark()}
    >
      ● Trace · marquer (M)
    </button>
  );
}
