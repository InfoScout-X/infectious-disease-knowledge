import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const contractsDir = path.resolve(__dirname, '..');
const qaPath = path.join(contractsDir, 'qa-v3.openapi.json');
const corePath = path.join(contractsDir, 'core-v3.openapi.json');
const outPath = path.join(contractsDir, 'openapi.v3.json');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function collectRefs(node, refs = new Set()) {
  if (Array.isArray(node)) {
    for (const item of node) collectRefs(item, refs);
  } else if (node && typeof node === 'object') {
    if (typeof node.$ref === 'string') {
      refs.add(node.$ref);
    }
    for (const value of Object.values(node)) {
      collectRefs(value, refs);
    }
  }
  return refs;
}

const qa = readJson(qaPath);
const core = readJson(corePath);

if (qa.openapi !== '3.1.0' || core.openapi !== '3.1.0') {
  throw new Error('Both OpenAPI specs must declare openapi 3.1.0');
}

const mergedPaths = { ...core.paths };
for (const [p, ops] of Object.entries(qa.paths)) {
  if (mergedPaths[p]) {
    throw new Error(`Duplicate path between core and qa specs: ${p}`);
  }
  mergedPaths[p] = ops;
}

const mergedSchemas = { ...core.components.schemas };
for (const [name, schema] of Object.entries(qa.components.schemas)) {
  if (mergedSchemas[name]) {
    if (JSON.stringify(mergedSchemas[name]) !== JSON.stringify(schema)) {
      throw new Error(`Conflicting schema definition: ${name}`);
    }
  } else {
    mergedSchemas[name] = schema;
  }
}

const mergedSecuritySchemes = {
  ...core.components.securitySchemes,
  ...qa.components.securitySchemes,
};

const merged = {
  openapi: '3.1.0',
  info: {
    title: '流病知源 · 总接口契约',
    version: '3.0.0',
  },
  servers: [{ url: '/api/v3' }],
  security: core.security ?? [],
  paths: mergedPaths,
  components: {
    securitySchemes: mergedSecuritySchemes,
    schemas: mergedSchemas,
  },
};

const operationIds = new Set();
let operationCount = 0;
const httpMethods = new Set(['get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'trace']);

for (const [p, pathItem] of Object.entries(merged.paths)) {
  for (const [method, op] of Object.entries(pathItem)) {
    if (!httpMethods.has(method.toLowerCase())) continue;
    operationCount += 1;
    if (!op.operationId) {
      throw new Error(`Missing operationId for ${method.toUpperCase()} ${p}`);
    }
    if (operationIds.has(op.operationId)) {
      throw new Error(`Duplicate operationId: ${op.operationId}`);
    }
    operationIds.add(op.operationId);
    if (!op.responses || Object.keys(op.responses).length === 0) {
      throw new Error(`Missing responses for ${method.toUpperCase()} ${p}`);
    }
  }
}

if (operationCount !== 25) {
  throw new Error(`Expected 25 operations (20 core/admin + 5 qa), got ${operationCount}`);
}

const refs = collectRefs(merged);
for (const ref of refs) {
  if (!ref.startsWith('#/components/schemas/')) {
    throw new Error(`Unsupported $ref format: ${ref}`);
  }
  const schemaName = ref.slice('#/components/schemas/'.length);
  if (!merged.components.schemas[schemaName]) {
    throw new Error(`Unresolved $ref: ${ref}`);
  }
}

fs.writeFileSync(outPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
console.log(
  `PASS: merged ${operationCount} operations and ${Object.keys(mergedSchemas).length} schemas into openapi.v3.json`,
);
