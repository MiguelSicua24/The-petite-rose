import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const PRODUCT_IMAGES_ID='virtual:product-images';
const resolvedProductImagesId=`\0${PRODUCT_IMAGES_ID}`;
const productImagesDirectory=path.join(path.dirname(fileURLToPath(import.meta.url)),'public','images');
const PRODUCT_IMAGE_FILES=Object.freeze(['astromelias.jpg','orquideas-cafe.jpg','girasoles.jpg','silvestre.jpg','anturio.jpg','cofre-primavera.jpg']);
const IMAGE_MIME_TYPES=Object.freeze({'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.gif':'image/gif'});

function productImagesPlugin(inlineImages){
  return{
    name:'inline-product-images',
    resolveId(source){return source===PRODUCT_IMAGES_ID?resolvedProductImagesId:null},
    load(id){
      if(id!==resolvedProductImagesId)return null;
      if(!fs.existsSync(productImagesDirectory))throw new Error(`Product image folder not found: ${productImagesDirectory}`);
      const images={};
      for(const filename of PRODUCT_IMAGE_FILES){
        const imagePath=path.join(productImagesDirectory,filename);
        const extension=path.extname(filename).toLowerCase();
        const mimeType=IMAGE_MIME_TYPES[extension];
        if(!mimeType||!fs.existsSync(imagePath))throw new Error(`Missing or unsupported product image: ${imagePath}`);
        if(inlineImages){
          const contents=fs.readFileSync(imagePath).toString('base64');
          images[filename]=`data:${mimeType};base64,${contents}`;
        }
      }
      return `export default ${JSON.stringify(images)};`;
    }
  };
}

export default defineConfig(({mode})=>({plugins:[react(),productImagesPlugin(mode==='share')]}));
