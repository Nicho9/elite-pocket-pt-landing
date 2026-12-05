import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import {createRequire} from "node:module";
import ts from "typescript";
const require=createRequire(import.meta.url),cache=new Map();
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),"../src/lib/consultations");
export function loadConsultation(name){
 const filename=path.resolve(root,`${name}.ts`);if(!filename.startsWith(root+path.sep))throw new Error("Outside consultation modules");if(cache.has(filename))return cache.get(filename);
 const module={exports:{}};cache.set(filename,module.exports);
 const code=ts.transpileModule(fs.readFileSync(filename,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 vm.runInNewContext(code,{module,exports:module.exports,structuredClone,Uint8Array,ArrayBuffer,console,URL,Blob,setTimeout,require(id){if(id==="jspdf")return require(id);if(id.startsWith("./"))return loadConsultation(id.slice(2));throw new Error(`Unapproved dependency: ${id}`);},fetch(){throw new Error("Network forbidden in isolated calculations/artifact generation");}},{filename});return module.exports;
}
