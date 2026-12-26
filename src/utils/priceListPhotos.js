async function tiffToPng(source,id) {
  const {decode}=await import('tiff');
  const [meta]=decode(source.buffer,{ignoreImageData:true,pages:[0]});
  if (!meta || meta.width*meta.height>8000000 || meta.bitsPerSample!==8 || meta.samplesPerPixel!==4) return null;
  const [image]=decode(source.buffer,{pages:[0]});
  const canvas=document.createElement('canvas');
  canvas.width=image.width;
  canvas.height=image.height;
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(image.data),image.width,image.height),0,0);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  return blob ? new File([blob],'product-'+id+'.png',{type:'image/png'}) : null;
}

// Use the original image bytes and cell anchors. Floating logos outside the photo column are ignored.
export async function embeddedPhotos(data) {
  const {default:ExcelJS}=await import('exceljs');
  const book=new ExcelJS.Workbook();
  await book.xlsx.load(data);
  const pictures=new Map();
  for (const sheet of book.worksheets) {
    if (sheet.state!=='visible') continue;
    const entries=[];
    for (const image of sheet.getImages()) {
      const anchor=image.range.tl;
      const source=book.getImage(image.imageId);
      if (!anchor || !source?.buffer) continue;
      const type={png:'image/png',jpeg:'image/jpeg',jpg:'image/jpeg',webp:'image/webp'}[source.extension];
      let file=type ? new File([source.buffer],'product-'+image.imageId+'.'+source.extension,{type}) : null;
      if (/^tiff?$/i.test(source.extension)) file=await tiffToPng(source,image.imageId).catch(()=>null);
      entries.push({line:anchor.nativeRow+1,column:anchor.nativeCol,file,extension:source.extension});
    }
    pictures.set(sheet.name,entries);
  }
  return pictures;
}

export function linkPhotos(rows,duplicates,entries,column) {
  const lines=new Map(rows.map(row=>[row.line,row.article.toUpperCase()]));
  for (const repeat of duplicates) lines.set(repeat.line,repeat.article);
  const photos=new Map(), unsupported=[];
  for (const picture of entries || []) {
    const article=lines.get(picture.line);
    if (!article || picture.column!==column) continue;
    if (!picture.file) {
      unsupported.push(article+' ('+picture.extension+')');
      continue;
    }
    if (!photos.has(article)) photos.set(article,[]);
    photos.get(article).push(picture);
  }
  for (const options of photos.values()) options.sort((a,b)=>a.line-b.line);
  return {photos,unsupported};
}

export async function attachPhotos(payload,photos,choice,uploaded,upload,progress) {
  const {uploadCatalogArchiveMedia}=await import('./catalogArchive.js');
  const media=new Map();
  const validRows=payload.map(row=>{
    const options=photos.get(row.article);
    if (!options?.length) return row;
    const picture=options.find(p=>p.line===choice[row.article]) || options[0];
    const url='photo:'+picture.file.name;
    media.set(url,picture.file);
    return {...row,photo1:url};
  });
  const result=await uploadCatalogArchiveMedia({success:true,archive:{media,uploaded},validRows},upload,progress);
  return result.map(({photo1,...row})=>photo1?{...row,patch:{...row.patch,photo1}}:row);
}
