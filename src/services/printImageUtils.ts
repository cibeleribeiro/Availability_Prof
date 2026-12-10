import { toPng } from 'html-to-image';

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugifyFileName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'grade';
}

export interface CapturedGridPage {
  label: string;
  dataUrl: string;
}

async function captureSingleDomSnapshot(
  element: HTMLElement
): Promise<string> {
  const scrollContainers = [
    element,
    ...Array.from(element.querySelectorAll<HTMLElement>('.overflow-x-auto')),
  ];
  const captureWidth = Math.max(
    element.offsetWidth,
    element.scrollWidth,
    ...scrollContainers.map((el) => el.scrollWidth)
  );
  const captureHeight = Math.max(element.offsetHeight, element.scrollHeight);

  return toPng(element, {
    cacheBust: true,
    pixelRatio: 2,
    backgroundColor: '#ffffff',
    skipFonts: true,
    width: captureWidth,
    height: captureHeight,
    style: {
      width: `${captureWidth}px`,
      margin: '0',
    },
    filter: (node) => {
      if (node instanceof HTMLElement) {
        if (node.classList.contains('no-print')) return false;
        if (node.getAttribute('data-capture-hidden') === 'true') return false;
      }
      return true;
    },
  });
}

/**
 * Captura a grade como uma ou mais imagens PNG de alta resolução.
 * Quando a grade possui turnos distintos (ex.: Turno da Manhã e Turno da Tarde
 * marcados com [data-shift-block]), gera uma imagem separada e completa para
 * cada turno, garantindo que cada página impressa traga a tabela inteira do turno.
 */
export async function captureElementPagesAsPngs(
  element: HTMLElement
): Promise<CapturedGridPage[]> {
  const shiftBlocks = Array.from(
    element.querySelectorAll<HTMLElement>('[data-shift-block]')
  );

  document.body.classList.add('capturing-grid-image');
  try {
    if (shiftBlocks.length <= 1) {
      if (shiftBlocks.length === 1) {
        shiftBlocks[0].setAttribute('data-capture-active-shift', 'true');
      }
      await nextPaint();
      const label =
        shiftBlocks[0]?.getAttribute('data-shift-label')?.trim() || '';
      const dataUrl = await captureSingleDomSnapshot(element);
      return [{ label, dataUrl }];
    }

    const pages: CapturedGridPage[] = [];
    for (let i = 0; i < shiftBlocks.length; i++) {
      shiftBlocks.forEach((block, idx) => {
        if (idx === i) {
          block.removeAttribute('data-capture-hidden');
          block.setAttribute('data-capture-active-shift', 'true');
        } else {
          block.setAttribute('data-capture-hidden', 'true');
          block.removeAttribute('data-capture-active-shift');
        }
      });

      await nextPaint();
      const label =
        shiftBlocks[i].getAttribute('data-shift-label')?.trim() ||
        `turno-${i + 1}`;
      const dataUrl = await captureSingleDomSnapshot(element);
      pages.push({ label, dataUrl });
    }
    return pages;
  } finally {
    shiftBlocks.forEach((block) => {
      block.removeAttribute('data-capture-hidden');
      block.removeAttribute('data-capture-active-shift');
    });
    document.body.classList.remove('capturing-grid-image');
  }
}

/**
 * Imprime diretamente a(s) imagem(ns) PNG de uma grade (somente a grade em si,
 * uma tabela completa por página em orientação paisagem com todas as cores).
 */
export async function printGridImages(
  element: HTMLElement,
  title: string
): Promise<void> {
  const pages = await captureElementPagesAsPngs(element);
  if (pages.length === 0) return;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    window.print();
    return;
  }

  const pagesHtml = pages
    .map(
      (page, index) => `
      <div class="print-page">
        <img src="${page.dataUrl}" alt="${escapeHtml(title)}${
          page.label ? ` - ${escapeHtml(page.label)}` : ''
        } (${index + 1})" />
      </div>`
    )
    .join('');

  doc.open();
  doc.write(`<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>
      @page {
        size: A4 landscape;
        margin: 6mm;
      }
      * {
        box-sizing: border-box;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff;
      }
      .print-page {
        width: 100%;
        height: 196mm;
        display: flex;
        align-items: flex-start;
        justify-content: center;
        page-break-after: always;
        break-after: page;
        overflow: hidden;
      }
      .print-page:last-child {
        page-break-after: auto;
        break-after: auto;
      }
      .print-page img {
        max-width: 100%;
        max-height: 100%;
        width: auto;
        height: auto;
        object-fit: contain;
        display: block;
      }
    </style>
  </head>
  <body>${pagesHtml}</body>
</html>`);
  doc.close();

  const imgs = Array.from(doc.querySelectorAll('img'));
  await Promise.all(
    imgs.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          })
    )
  );

  const win = iframe.contentWindow;
  await new Promise<void>((resolve) => {
    win.requestAnimationFrame(() => resolve());
  });

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 500);
  };

  win.addEventListener('afterprint', cleanup, { once: true });
  win.focus();
  win.print();
  window.setTimeout(() => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }, 120_000);
}

/**
 * Baixa a(s) imagem(ns) PNG da grade (uma por turno quando houver turnos distintos).
 */
export async function downloadGridImages(
  element: HTMLElement,
  fileBaseName: string
): Promise<number> {
  const pages = await captureElementPagesAsPngs(element);
  const baseSlug = slugifyFileName(fileBaseName);

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const suffix =
      pages.length > 1
        ? `-${slugifyFileName(page.label || `parte-${i + 1}`)}`
        : '';
    const link = document.createElement('a');
    link.download = `${baseSlug}${suffix}.png`;
    link.href = page.dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (i < pages.length - 1) {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  return pages.length;
}
