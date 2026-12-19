import { useHealthHealth } from "#libs/api";

/** The server's version, at the bottom of the page; nothing while the server cannot be reached. */
export function ServerVersion() {
  const { data } = useHealthHealth();
  if (!data) return null;
  return <footer>serveur v{data.version}</footer>;
}
