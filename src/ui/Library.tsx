import { useState } from 'react'
import { formatDay, formatDuration } from '../domain/dates'
import type { Book, BookStatus } from '../domain/types'
import { makeId, type Store } from '../store/useStore'
import { ConfirmButton, Field, Meter, PageHead, Segmented, Sheet } from './components'

const SHELVES: [BookStatus, string][] = [['lendo', 'Lendo'], ['quero', 'Quero ler'], ['lido', 'Lidos'], ['abandonado', 'Parados']]

const stars = (n = 0) => '★'.repeat(n) + '☆'.repeat(5 - n)

const cover = (title: string) => `var(--area-${([...title].reduce((s, c) => s + c.charCodeAt(0), 0) % 6) + 1})`

export function Library({ store }: { store: Store }) {
  const { data, today, update } = store
  const [shelf, setShelf] = useState<BookStatus>('lendo')
  const [book, setBook] = useState<Book | 'new' | null>(null)
  const [reading, setReading] = useState<Book | null>(null)
  const [search, setSearch] = useState('')

  const year = today.slice(0, 4)
  const finished = data.books.filter((b) => b.status === 'lido' && b.finishedAt?.startsWith(year)).length
  const sessions = data.readings.filter((r) => r.date.startsWith(year))
  const q = search.trim().toLowerCase()
  const list = data.books.filter((b) => (q ? `${b.title} ${b.author}`.toLowerCase().includes(q) : b.status === shelf))

  return (
    <>
      <PageHead title="Biblioteca">
        <button className="btn" onClick={() => setBook('new')}>Adicionar livro</button>
      </PageHead>
      <p className="meta">
        <span>Em {year}: {finished} {finished === 1 ? 'livro terminado' : 'livros terminados'}</span>
        <span>{sessions.reduce((s, r) => s + r.pages, 0)} páginas</span>
        <span>{formatDuration(sessions.reduce((s, r) => s + r.minutes, 0))} de leitura</span>
      </p>
      <input type="search" aria-label="Buscar livro" placeholder="Buscar por título ou autor" value={search} onChange={(e) => setSearch(e.target.value)} />
      {!q && <Segmented value={shelf} onChange={setShelf} options={SHELVES} />}

      {list.length === 0 && <p className="empty">{q ? 'Nenhum livro encontrado.' : 'Esta prateleira está vazia.'}</p>}
      <ul className="list cards">
        {list.map((b) => (
          <li key={b.id} className="book">
            <div className="cover" style={{ borderColor: cover(b.title) }} aria-hidden="true">{b.title}</div>
            <div className="book-info">
              <strong>{b.title}</strong>
              <span className="meta">{b.author}</span>
              {b.status === 'lendo' && (
                <>
                  <Meter value={b.page} max={b.pages} label={`Progresso de ${b.title}`} />
                  <span className="meta">página {b.page} de {b.pages} ({Math.round((b.page / b.pages) * 100)}%)</span>
                </>
              )}
              {b.status === 'lido' && <span className="gold" aria-label={`${b.rating ?? 0} de 5 estrelas`}>{stars(b.rating)}</span>}
              {b.finishedAt && <span className="meta">terminado em {formatDay(b.finishedAt, { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
              {b.review && <span className="review">{b.review}</span>}
              <div className="row">
                {(b.status === 'lendo' || b.status === 'quero') && <button className="btn" onClick={() => setReading(b)}>Registrar leitura</button>}
                <button className="btn ghost" onClick={() => setBook(b)}>{b.status === 'lido' ? 'Resenha' : 'Editar'}</button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {reading && (
        <Sheet
          title={reading.title}
          onClose={() => setReading(null)}
          onSubmit={(f) => {
            const page = Math.min(reading.pages, Number(f.get('page')))
            const minutes = Number(f.get('minutes'))
            const date = String(f.get('date'))
            const done = page >= reading.pages
            update((d) => ({
              ...d,
              readings: [...d.readings, { id: makeId(), bookId: reading.id, date, minutes, pages: Math.max(0, page - reading.page) }],
              books: d.books.map((b) => (b.id === reading.id ? { ...b, page, status: done ? 'lido' : 'lendo', startedAt: b.startedAt ?? date, finishedAt: done ? date : undefined } : b)),
            }))
            if (done) { setShelf('lido') } else setShelf('lendo')
          }}
        >
          <Field label={`Parei na página (de ${reading.pages})`} htmlFor="page"><input id="page" name="page" type="number" min={reading.page} max={reading.pages} required autoFocus inputMode="numeric" /></Field>
          <Field label="Minutos lendo" htmlFor="minutes"><input id="minutes" name="minutes" type="number" min={1} max={1440} required defaultValue={20} /></Field>
          <Field label="Data" htmlFor="date"><input id="date" name="date" type="date" required defaultValue={today} max={today} /></Field>
        </Sheet>
      )}

      {book && <BookSheet store={store} book={book === 'new' ? null : book} shelf={shelf} onClose={() => setBook(null)} />}
    </>
  )
}

function BookSheet({ store, book, shelf, onClose }: { store: Store; book: Book | null; shelf: BookStatus; onClose: () => void }) {
  const { today, update } = store
  const [status, setStatus] = useState<BookStatus>(book?.status ?? shelf)
  const save = (f: FormData) => {
    const pages = Number(f.get('pages'))
    const next: Book = {
      id: book?.id ?? makeId(),
      title: String(f.get('title')).trim(),
      author: String(f.get('author')).trim(),
      pages,
      page: status === 'lido' ? pages : Math.min(pages, Number(f.get('page')) || 0),
      status,
      rating: Number(f.get('rating')) || undefined,
      review: String(f.get('review') ?? '').trim() || undefined,
      startedAt: book?.startedAt ?? (status === 'lendo' ? today : undefined),
      finishedAt: status === 'lido' ? String(f.get('finishedAt')) || today : undefined,
    }
    update((d) => ({ ...d, books: book ? d.books.map((b) => (b.id === book.id ? next : b)) : [...d.books, next] }))
  }
  return (
    <Sheet title={book ? 'Editar livro' : 'Adicionar livro'} onClose={onClose} onSubmit={save}>
      <Field label="Título" htmlFor="title"><input id="title" name="title" required defaultValue={book?.title} /></Field>
      <Field label="Autor" htmlFor="author"><input id="author" name="author" defaultValue={book?.author} /></Field>
      <div className="grid-2">
        <Field label="Páginas" htmlFor="pages"><input id="pages" name="pages" type="number" min={1} required defaultValue={book?.pages} /></Field>
        <Field label="Prateleira" htmlFor="status">
          <select id="status" value={status} onChange={(e) => setStatus(e.target.value as BookStatus)}>
            {SHELVES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </Field>
        {status !== 'lido' && <Field label="Página atual" htmlFor="page"><input id="page" name="page" type="number" min={0} defaultValue={book?.page ?? 0} /></Field>}
        {status === 'lido' && <Field label="Terminado em" htmlFor="finishedAt"><input id="finishedAt" name="finishedAt" type="date" max={today} defaultValue={book?.finishedAt ?? today} /></Field>}
        <Field label="Nota" htmlFor="rating">
          <select id="rating" name="rating" defaultValue={book?.rating ?? 0}>
            <option value={0}>Sem nota</option>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{stars(n)}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Resenha e anotações" htmlFor="review"><textarea id="review" name="review" rows={5} defaultValue={book?.review} /></Field>
      {book && (
        <ConfirmButton confirm="Excluir livro?" onConfirm={() => { update((d) => ({ ...d, books: d.books.filter((b) => b.id !== book.id), readings: d.readings.filter((r) => r.bookId !== book.id) })); onClose() }}>
          Excluir livro
        </ConfirmButton>
      )}
    </Sheet>
  )
}
