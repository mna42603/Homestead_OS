// Build locally. Keep the generated file outside the source directory.
import {readFileSync,writeFileSync} from 'node:fs';
const read = path=>readFileSync(new URL(path,import.meta.url),'utf8');
const html=read('index.html')
  .replace('<link rel="stylesheet" href="atlas.css">',()=>'<style>'+read('atlas.css')+'</style>')
  .replace(/<script src="(https:[^"]+)"><\/script>/g,(_,url)=>
    '<script>if(location.hash==="#farm")document.write(\'<script src="'+url+'"><\\/script>\')</script>')
  .replace(/<script src="([\w-]+\.js)"><\/script>/g,(_,path)=>{
    let js=read(path);
    if(path==='sample.js') js=js.replace("location.hash==='#sample'","location.hash!=='#farm'");
    if(path==='paper.js') js=js.replace("$('atlasReference').hidden=!isPaper()","$('atlasReference').hidden=true");
    return '<script>\n'+js+'\n</script>';
  }).replace('</head>','<style>#atlasReference{display:none!important}</style></head>');
writeFileSync(process.argv[2] || 'Haven-Creek-Atlas.html',html);
