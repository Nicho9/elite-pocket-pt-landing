import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'../src/lib/consultations');
const cache=new Map();
export function loadIntegration(name,imports={},globals={}){
  const file=path.resolve(root,`${name}.ts`);if(!file.startsWith(root+path.sep))throw new Error('Module outside consultation boundary');
  const isolated=Object.keys(imports).length>0||Object.keys(globals).length>0;
  if(!isolated&&cache.has(file))return cache.get(file);const loadedModule={exports:{}};if(!isolated)cache.set(file,loadedModule.exports);
  const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  vm.runInNewContext(code,{module:loadedModule,exports:loadedModule.exports,structuredClone,Request,Response,URL,TextDecoder,AbortController,setTimeout,clearTimeout,console,
    require(id){if(Object.hasOwn(imports,id))return imports[id];if(id.startsWith('./'))return loadIntegration(id.slice(2),imports,globals);throw new Error(`Unexpected dependency ${id}`);},fetch(){throw new Error('Network forbidden in consultation unit tests');},...globals},{filename:file});
  return loadedModule.exports;
}
