import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { relative, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = new URL('../apps/web/dist/', import.meta.url);
const files = [];
for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
  if (entry.isFile() && entry.name !== 'sw.js')
    files.push(
      '/' + relative(fileURLToPath(root), join(entry.parentPath, entry.name)).split(sep).join('/'),
    );
}
const hash = createHash('sha256');
for (const file of files) hash.update(await readFile(new URL('.' + file, root)));
const version = hash.digest('hex').slice(0, 12);
await writeFile(
  new URL('sw.js', root),
  `const CACHE='vaultbridge-shell-${version}';
const FILES=${JSON.stringify([...files, '/'])};
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)));self.skipWaiting()});
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('vaultbridge-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||!FILES.includes(url.pathname))return;event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(url.pathname))||fetch(event.request)))});
`,
);
console.log(`Offline app shell: ${files.length} assets, cache ${version}`);
