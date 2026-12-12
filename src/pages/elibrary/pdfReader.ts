import { pdfjs } from 'react-pdf';
import PdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker';

pdfjs.GlobalWorkerOptions.workerPort = new PdfjsWorker();

export { pdfjs };
