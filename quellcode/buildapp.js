const fs=require('fs');const B='/tmp/build/';
const safe=s=>s.replace(/<\/script/gi,'<\\/script');
let h=fs.readFileSync(B+'app.html','utf8');
const icons=[0,1,2,3].map(i=>'data:image/png;base64,'+fs.readFileSync(`${B}icon${i}.png`).toString('base64'));
const rep={'/*PDFMAKE*/':fs.readFileSync(B+'node_modules/pdfmake/build/pdfmake.min.js','utf8'),'/*VFS*/':fs.readFileSync(B+'node_modules/pdfmake/build/vfs_fonts.js','utf8'),
'/*DOCX*/':fs.readFileSync(B+'node_modules/docx/dist/index.iife.js','utf8'),'/*CORE*/':fs.readFileSync(B+'core.js','utf8'),'/*IMPP*/':fs.readFileSync(B+'importparse.js','utf8'),'/*OCRP*/':fs.readFileSync(B+'ocrparse.js','utf8'),'/*AGB*/':fs.readFileSync(B+'agb.json','utf8'),'/*ICONS*/':JSON.stringify(icons)};
for(const [k,v] of Object.entries(rep)){const i=h.indexOf(k);if(i<0)throw k;h=h.slice(0,i)+safe(v)+h.slice(i+k.length);}
fs.mkdirSync('/mnt/project-files/rechnungssystem/',{recursive:true});
const BID=String(Date.now());h=h.replace("'__BUILD__'","'"+BID+"'");fs.writeFileSync('/tmp/build/version.txt',BID);fs.writeFileSync('/tmp/build/Rechnungssystem.html',h);console.log((h.length/1e6).toFixed(1)+'MB');
