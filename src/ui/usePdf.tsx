// Abre um PDF no aparelho, pedindo a senha quando precisa. A senha nunca é gravada nem enviada.
import { useId, useState } from 'react'
import { Field } from './components'
import { PdfPasswordError, readPdfLines } from './readPdf'

/** vale enquanto o app estiver aberto, para não repetir a cada arquivo */
let lastPassword = ''

export function usePdf(onLines: (lines: string[]) => void, onError: (error: Error) => void, onStatus: (message: string) => void) {
  const [locked, setLocked] = useState<ArrayBuffer | null>(null)
  const id = useId()

  const open = async (bytes: ArrayBuffer, password = lastPassword) => {
    onStatus('Abrindo o PDF…')
    try {
      const lines = await readPdfLines(bytes, password || undefined)
      if (password) lastPassword = password
      setLocked(null)
      onStatus('')
      onLines(lines)
    } catch (error) {
      if (!(error instanceof PdfPasswordError)) {
        setLocked(null)
        return onError(error as Error)
      }
      setLocked(bytes)
      // a senha lembrada de outro arquivo pode não servir: só reclama da que a pessoa digitou agora
      onStatus(error.wrong && password !== lastPassword ? error.message : '')
    }
  }

  const form = locked && (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault()
        void open(locked, String(new FormData(e.currentTarget).get('pdf-password')).trim())
      }}
    >
      <Field label="Senha do PDF" htmlFor={id}>
        <input id={id} name="pdf-password" type="password" inputMode="numeric" autoComplete="off" required autoFocus />
      </Field>
      <p className="meta">Costuma ser o começo do CPF do titular, de 3 a 6 dígitos. Ela não é salva nem enviada.</p>
      <div className="row">
        <button className="btn" type="submit">Abrir PDF</button>
        <button className="btn ghost" type="button" onClick={() => { setLocked(null); onStatus('') }}>Cancelar</button>
      </div>
    </form>
  )

  return { open, form, close: () => setLocked(null) }
}

export const isPdf = (file: File) => /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
