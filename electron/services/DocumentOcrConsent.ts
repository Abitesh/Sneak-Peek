import { dialog } from 'electron';

/** Invoke only from a user-authorized native document picker/upload. */
export async function requestLocalDocumentOcr(): Promise<boolean> {
  const answer = await dialog.showMessageBox({type:'question',buttons:['Cancel OCR','Run local OCR'],defaultId:0,cancelId:0,
    message:'Some PDF pages have no readable text.',detail:'Run optional local English OCR using installed Poppler and Tesseract? It processes up to 8 missing pages without uploading the PDF for OCR. Recognition can be inaccurate. Your existing profile analysis and answer settings may send extracted text to the selected AI provider. Incomplete documents cannot be indexed as complete evidence.'});
  return answer.response === 1;
}
