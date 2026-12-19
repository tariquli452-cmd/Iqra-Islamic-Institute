import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

async function renderElementOnPdfPage(
  pdf: jsPDF,
  target: HTMLElement,
  isFirstPage: boolean,
  orientation: 'portrait' | 'landscape'
): Promise<void> {
  const dataUrl = await toPng(target, {
    cacheBust: true,
    pixelRatio: 2,
    backgroundColor: '#ffffff',
    skipFonts: true,
  });

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to render document image'));
    img.src = dataUrl;
  });

  if (!isFirstPage) {
    pdf.addPage('a4', orientation);
  }

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = orientation === 'landscape' ? 5 : 8;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2;

  const imgAspect = img.height / img.width;
  let renderWidth = usableWidth;
  let renderHeight = renderWidth * imgAspect;

  if (renderHeight > usableHeight) {
    renderHeight = usableHeight;
    renderWidth = renderHeight / imgAspect;
  }

  const xOffset = (pageWidth - renderWidth) / 2;
  pdf.addImage(dataUrl, 'PNG', xOffset, margin, renderWidth, renderHeight, undefined, 'FAST');
}

export async function downloadElementAsA4Pdf(
  element: HTMLElement,
  filename: string,
  orientation: 'portrait' | 'landscape' = 'portrait'
): Promise<void> {
  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
  });

  const sheets = !element.classList.contains('a4-sheet')
    ? Array.from(element.querySelectorAll<HTMLElement>('.a4-sheet, .a4-sheet-landscape'))
    : [];

  if (sheets.length > 1) {
    for (let i = 0; i < sheets.length; i += 1) {
      await renderElementOnPdfPage(pdf, sheets[i], i === 0, orientation);
    }
  } else {
    await renderElementOnPdfPage(
      pdf,
      sheets.length === 1 ? sheets[0] : element,
      true,
      orientation
    );
  }

  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export async function handleSmartPrint(
  element: HTMLElement | null,
  filename: string,
  orientation: 'portrait' | 'landscape' = 'portrait'
): Promise<'printed' | 'downloaded'> {
  const start = Date.now();
  try {
    window.print();
  } catch {
    // Print blocked in sandboxed iframe
  }
  const elapsed = Date.now() - start;
  if (elapsed < 50 && element) {
    await downloadElementAsA4Pdf(element, filename, orientation);
    return 'downloaded';
  }
  return 'printed';
}
