export type PreparedDocumentPage={id:string;dataUrl:string;mimeType:string;fileName:string;pageNumber:number};
export async function prepareReceiptDocuments(files:File[]):Promise<PreparedDocumentPage[]>{return Promise.all(files.map(async(file,index)=>({id:crypto.randomUUID(),dataUrl:URL.createObjectURL(file),mimeType:file.type||"image/jpeg",fileName:file.name,pageNumber:index+1})))}
