import { sep } from "node:path";
import type { EntityDefinition } from "./entityRegistry.js";

// A codeField entity (actions, action-modules) stores a record one directory deeper than other
// entities - <baseFileName>/metadata.json, with its code alongside as a sidecar code.js - see
// localEntityFiles.ts's metadataFilePath. fs.watch's own `filename` is relative to the watched
// entity directory, so this works out which record (if any) a raw watch event belongs to either
// way. Returns undefined for an event that isn't one of this entity's own record files.
export function baseFileNameFromWatchEvent(
  entity: EntityDefinition,
  filename: string
): string | undefined {
  if (!entity.codeField) {
    return filename.endsWith(".json") ? filename.slice(0, -".json".length) : undefined;
  }

  const [baseFileName, leafFileName, ...rest] = filename.split(sep);
  if (rest.length > 0) return undefined;
  if (leafFileName !== "metadata.json" && leafFileName !== "code.js") return undefined;
  return baseFileName;
}
