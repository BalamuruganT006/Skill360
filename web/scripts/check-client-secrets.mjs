import {readdir,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const root=resolve('.next/static');
const names=['SUPABASE_SERVICE_ROLE_KEY','SUPABASE_DB_URL','GITHUB_TOKEN','LEETCODE_STATS_TOKEN','CRON_SECRET'];
let local='';try{local=await readFile('.env.local','utf8')}catch{}
const vars={...Object.fromEntries(local.split(/\r?\n/).filter(l=>l&&!l.startsWith('#')&&l.includes('=')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1).replace(/^['"]|['"]$/g,'')]})),...process.env};
const secrets=names.map(n=>vars[n]).filter(v=>v&&v.length>12);
let scanned=0;
async function walk(path){for(const entry of await readdir(path,{withFileTypes:true})){const file=join(path,entry.name);if(entry.isDirectory())await walk(file);else if(/\.(js|json|map|html)$/.test(file)){const text=await readFile(file,'utf8');scanned++;if(secrets.some(secret=>text.includes(secret))||/sb_secret_[A-Za-z0-9_-]{12,}/.test(text))throw new Error('Server credential detected in client output: '+file)}}}
try{await walk(root);console.log(`Client output checked: ${scanned} files; no configured server secrets detected.`)}catch(e){console.error(e instanceof Error?e.message:'Client secret check failed');process.exitCode=1}
