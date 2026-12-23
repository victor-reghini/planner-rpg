import { useState } from 'react'
import type { Cloud } from '../cloud/useCloud'
import { ConfirmButton } from './components'

const STATUS = {
  sincronizando: 'Sincronizando…',
  salvo: 'Tudo salvo na nuvem.',
  offline: 'Sem conexão com a nuvem. Salvo neste aparelho e enviado quando a rede voltar.',
  erro: '',
  conflito: 'Escolha, no alto da tela, quais dados manter.',
}

export function Account({ cloud, demo }: { cloud: Cloud; demo: boolean }) {
  const [pending, setPending] = useState(false)
  if (!cloud.enabled) return null

  return (
    <section className="panel">
      <h2>Conta</h2>
      {cloud.user === undefined && <p className="muted">Carregando o login…</p>}
      {cloud.user === null && (
        <>
          <p className="muted">Entre para guardar o planner na nuvem e usar em mais de um aparelho.{demo && ' Os dados de exemplo não são enviados.'}</p>
          <button className="btn" onClick={cloud.signIn}>Entrar com Google</button>
        </>
      )}
      {cloud.user && (
        <>
          <p className="muted">{cloud.user.email}</p>
          <p role="status" className={cloud.status === 'erro' ? 'warn-text' : ''}>{cloud.status === 'erro' ? cloud.message : STATUS[cloud.status]}</p>
          {pending ? (
            <>
              <p className="warn-text">⚠ Há mudanças que ainda não chegaram à nuvem. Se sair agora, elas se perdem.</p>
              <div className="row">
                <ConfirmButton confirm="Perder as mudanças?" onConfirm={() => cloud.signOut(true)}>Sair mesmo assim</ConfirmButton>
                <button className="btn ghost" onClick={() => setPending(false)}>Continuar conectado</button>
              </div>
            </>
          ) : (
            <ConfirmButton confirm="Sair e limpar este aparelho?" onConfirm={async () => setPending(!(await cloud.signOut(false)))}>Sair</ConfirmButton>
          )}
        </>
      )}
      {cloud.error && <p role="alert" className="warn-text">{cloud.error}</p>}
    </section>
  )
}

export function ConflictBanner({ cloud }: { cloud: Cloud }) {
  if (!cloud.user || cloud.status !== 'conflito') return null
  return (
    <div className="banner warn" role="alert">
      <span>Este aparelho e a nuvem têm dados diferentes. Qual você quer manter? O outro é apagado.</span>
      <ConfirmButton confirm="Apagar os deste aparelho?" onConfirm={() => cloud.resolve('nuvem')}>Usar os da nuvem</ConfirmButton>
      <ConfirmButton confirm="Apagar os da nuvem?" onConfirm={() => cloud.resolve('aparelho')}>Usar os deste aparelho</ConfirmButton>
    </div>
  )
}
