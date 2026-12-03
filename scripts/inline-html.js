import fs from 'node:fs';
import path from 'node:path';

const outputDirectory=path.resolve('dist');
const inputHtmlPath=path.join(outputDirectory,'index.html');
const outputHtmlPath=path.join(outputDirectory,'the-petite-rose.html');

if(!fs.existsSync(inputHtmlPath)){
  throw new Error(`Vite build output not found: ${inputHtmlPath}`);
}

const readBuildAsset=(url)=>{
  const relativePath=decodeURIComponent(url).replace(/^[/\\]+/,'');
  const assetPath=path.resolve(outputDirectory,relativePath);
  if(!assetPath.startsWith(`${outputDirectory}${path.sep}`)){
    throw new Error(`Build asset is outside the output directory: ${url}`);
  }
  return fs.readFileSync(assetPath,'utf8');
};

let html=fs.readFileSync(inputHtmlPath,'utf8');
let inlinedScripts=0;
let inlinedStylesheets=0;

html=html.replace(/<script\b[^>]*\bsrc=(["'])(.*?)\1[^>]*>\s*<\/script>/gi,(_tag,_quote,src)=>{
  inlinedScripts++;
  const script=readBuildAsset(src).replace(/<\/script/gi,'<\\/script');
  return `<script type="module">${script}</script>`;
});

html=html.replace(/<link\b[^>]*>/gi,tag=>{
  const rel=tag.match(/\brel=(["'])(.*?)\1/i);
  const href=tag.match(/\bhref=(["'])(.*?)\1/i);
  if(!rel||rel[2].toLowerCase()!=='stylesheet'||!href||/^(?:[a-z]+:)?\/\//i.test(href[2]))return tag;
  inlinedStylesheets++;
  const css=readBuildAsset(href[2]).replace(/<\/style/gi,'<\\/style');
  return `<style>${css}</style>`;
});

if(inlinedScripts===0||inlinedStylesheets===0){
  throw new Error(`Expected to inline JavaScript and CSS; found ${inlinedScripts} script(s) and ${inlinedStylesheets} stylesheet(s).`);
}

html=html.replace(/<link\b[^>]*\b(?:fonts\.googleapis\.com|fonts\.gstatic\.com)[^>]*>/gi,'');
fs.writeFileSync(outputHtmlPath,html);
console.log(`Created standalone HTML: ${outputHtmlPath}`);
