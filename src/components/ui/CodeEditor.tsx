"use client";

import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";

// Bundle the read-only viewer and its worker with the app, without a remote AMD loader.
Object.assign(globalThis, {
  MonacoEnvironment: {
    getWorker: () => new Worker(new URL("monaco-editor/editor/editor.worker.js", import.meta.url), { type: "module" }),
  },
});
loader.config({ monaco });
export default Editor;
