import type { ObjectStorage } from "@ibm/platform";
import type { ExportFiles } from "../application/data-export.js";

export function exportFiles(storage: ObjectStorage): ExportFiles {
  return {
    putJson: (key, body) => storage.put("exports", key, body, "application/json"),
    link: (bucket, key, name) => storage.presignGet(bucket, key, name),
  };
}
