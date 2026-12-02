import { existsSync } from "node:fs";
import path from "node:path";

type SnapshotName = "management" | "deliveries";

export const dataUnavailableMessage = "Os dados de entregas estão indisponíveis no momento.";

function snapshotPath(name: SnapshotName) {
  return path.join(process.cwd(), "data", `${name}.json`);
}

export function hasDataSnapshot(name: SnapshotName) {
  return existsSync(snapshotPath(name));
}

export function isMissingDataSnapshot(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT" && "path" in error
    && (error.path === snapshotPath("management") || error.path === snapshotPath("deliveries"));
}

export function dataUnavailableResponse() {
  return Response.json({ error: dataUnavailableMessage }, { status: 503 });
}

export function dataResponse(load: () => unknown) {
  try {
    return Response.json(load());
  } catch (error) {
    if (isMissingDataSnapshot(error)) return dataUnavailableResponse();
    throw error;
  }
}
