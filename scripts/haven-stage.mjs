import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function config(target) {
  if (!['pages','nas'].includes(target)) throw Error('Choose pages or nas');
  return {
    base: target === 'pages' ? '/homestead-preview/' : '/',
    mode: 'demo',
    publicDir: false,
    define: {
      'import.meta.env.VITE_APP_MODE': '"demo"',
      'import.meta.env.VITE_DEMO_DEPLOYMENT': '"local"',
      'import.meta.env.VITE_HAVEN_PREVIEW': '"1"',
    },
    plugins: [{
      name: 'haven-static-only',
      transformIndexHtml: { order: 'pre', handler(html) {
        return html.replace('href="/favicon.svg"', 'href="%BASE_URL%favicon.svg"');
      }},
    }],
  };
}

// Only a fresh build is eligible. No workflow, publish token or live service is needed.
export async function audit(dir, target) {
  const {base}=config(target);
  const files=new Map();
  async function walk(prefix='') {
    for (const item of await readdir(join(dir,prefix),{withFileTypes:true})) {
      const name=prefix+item.name;
      if(item.isDirectory() && name==='assets') { await walk('assets/'); continue; }
      if(!item.isFile() || !/^(index\.html|favicon\.svg|assets\/[\w.-]+\.(js|css|svg|png|webp|jpg|woff2?))$/.test(name))
        throw Error('Unexpected output: '+name);
      files.set(name,await readFile(join(dir,name)));
    }
  }
  await walk();
  const html=files.get('index.html')?.toString()||'';
  if(!html.includes('Content-Security-Policy') || !html.includes("connect-src 'none'") || !html.includes('noindex'))
    throw Error('Missing local demo policy');
  const refs=Array.from(html.matchAll(/\b(?:src|href)=["']([^"']+)["']/g),m=>m[1]);
  if(!refs.some(s=>s.endsWith('.js'))||!refs.includes(base+'favicon.svg'))throw Error('Missing entry or favicon');
  for(const ref of refs)if(!ref.startsWith(base)||!files.has(ref.slice(base.length)))throw Error('Bad asset reference: '+ref);
  const hashes={};
  for(const [name,data] of files) {
    if(/\.(js|css|html|svg)$/.test(name) && /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|github_pat_[a-zA-Z0-9_]{20,}/.test(data.toString())) throw Error('Review sensitive output in '+name);
    hashes[name]=createHash('sha256').update(data).digest('hex');
  }
  return hashes;
}

async function stage(target) {
  const options=config(target);
  const {build}=await import('vite');
  const parent=resolve('.haven-stage');
  await mkdir(parent,{recursive:true});
  const release=await mkdtemp(join(parent,target+'-'));
  const dir=join(release,'site');
  await build({...options,envDir:release,build:{outDir:dir,sourcemap:false,copyPublicDir:false}});
  await copyFile('public/favicon.svg',join(dir,'favicon.svg'));
  const hashes=await audit(dir,target);
  await writeFile(join(release,'manifest.json'),JSON.stringify({target,base:options.base,hashes},null,2));
  if(target==='nas')await copyFile('deploy/compose.preview.yaml',join(release,'compose.yaml'));
  console.log('Local demo candidate only. Inspect before release:',release);
}
if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url)await stage(process.argv[2]);
