import { sep } from "node:path";
import type { EntityDefinition } from "./entityRegistry.js";
import { hasCodeSidecars } from "./localEntityFiles.js";

// A codeField/nestedCodeFields entity (actions, action-modules, universal-login-template,
// prompts-partials) stores a record one (or more) directories deeper than other entities -
// <baseFileName>/metadata.json, with its code alongside as one or more sidecar files - see
// localEntityFiles.ts's metadataFilePath/writeNestedCodeFields. fs.watch's own `filename` is
// relative to the watched entity directory, so this works out which record (if any) a raw watch
// event belongs to either way. Returns undefined for an event that isn't one of this entity's own
// record files.
export function baseFileNameFromWatchEvent(
  entity: EntityDefinition,
  filename: string
): string | undefined {
  if (!hasCodeSidecars(entity)) {
    return filename.endsWith(".json") ? filename.slice(0, -".json".length) : undefined;
  }

  const [baseFileName, ...rest] = filename.split(sep);

  if (entity.codeField) {
    // Exactly one level deep: <baseFileName>/metadata.json or <baseFileName>/<sidecar file name>
    // (e.g. "code.js", or "body.liquid" for universal-login-template's own codeFileExtension).
    if (rest.length !== 1) return undefined;
    const sidecarFileName = `${entity.codeField}${entity.codeFileExtension ?? ".js"}`;
    return rest[0] === "metadata.json" || rest[0] === sidecarFileName
      ? baseFileName
      : undefined;
  }

  // nestedCodeFields: metadata.json lives directly under <baseFileName>/, but its sidecars can be
  // arbitrarily deep (<baseFileName>/<screen>/<insertion-point>.liquid) - matched by extension
  // rather than one fixed name, since there's no single static sidecar file name here.
  if (rest.length === 0) return undefined;
  if (rest.length === 1 && rest[0] === "metadata.json") return baseFileName;
  const extension = entity.codeFileExtension ?? ".js";
  return rest[rest.length - 1].endsWith(extension) ? baseFileName : undefined;
}
