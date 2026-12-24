// Abre o PDF no próprio aparelho (pdf.js, carregado só quando precisa). A senha não sai daqui.
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { toLines } from '../domain/pdfInvoice'

export class PdfPasswordError extends Error {
  constructor(readonly wrong: boolean) {
    super(wrong ? 'Senha incorreta.' : 'Este PDF tem senha.')
  }
}

const MAX_PAGES = 30

export async function readPdfLines(bytes: ArrayBuffer, password?: string): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  // o pdf.js toma posse do buffer: entrega uma cópia para poder tentar outra senha
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)), password })
  try {
    const doc = await task.promise
    const lines: string[] = []
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const content = await (await doc.getPage(n)).getTextContent()
      lines.push(...toLines(content.items.flatMap((i) => ('str' in i ? [{ str: i.str, x: i.transform[4] as number, y: i.transform[5] as number, width: i.width }] : []))))
    }
    return lines
  } catch (error) {
    if ((error as Error).name === 'PasswordException') throw new PdfPasswordError(Boolean(password))
    throw new Error(`Não consegui abrir este PDF. Detalhe: ${(error as Error).message.slice(0, 120)}`)
  } finally {
    await task.destroy()
  }
}
