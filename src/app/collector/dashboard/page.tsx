'use client'

import { useSession, signOut } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'

interface ProductType {
  _id: string
  name: string
  pointsPerKg: number
}

interface RecentTransaction {
  _id: string
  userName: string
  productName: string
  amount: number
  pointsEarned: number
  txHash?: string
  createdAt: string
}

export default function CollectorDashboardPage() {
  const { data: session, status } = useSession()
  const router = useRouter()

  const [products, setProducts] = useState<ProductType[]>([])
  const [recentTransactions, setRecentTransactions] = useState<RecentTransaction[]>([])
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 10
  const [formData, setFormData] = useState({
    userWallet: '',
    productTypeId: '',
    amount: '',
  })
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState({ type: '', text: '' })
  const collectorId = session?.user?.id

  // --- NEW: report timeframe + mock collections + download helpers ---
  const [reportTimeframe, setReportTimeframe] = useState<'7d' | '30d' | '90d' | 'all'>('30d')

  const mockCollections: RecentTransaction[] = useMemo(() => {
    const isoDaysAgo = (daysAgo: number) => new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString()
    return [
      {
        _id: 'mock-1',
        userName: 'Mock User A',
        productName: 'Plástico',
        amount: 2.4,
        pointsEarned: 24.0,
        txHash: undefined,
        createdAt: isoDaysAgo(2),
      },
      {
        _id: 'mock-2',
        userName: 'Mock User B',
        productName: 'Vidrio',
        amount: 5.1,
        pointsEarned: 40.8,
        txHash: undefined,
        createdAt: isoDaysAgo(6),
      },
      {
        _id: 'mock-3',
        userName: 'Mock User C',
        productName: 'Papel/Cartón',
        amount: 3.0,
        pointsEarned: 18.0,
        txHash: undefined,
        createdAt: isoDaysAgo(10),
      },
      {
        _id: 'mock-4',
        userName: 'Mock User A',
        productName: 'Metal',
        amount: 1.2,
        pointsEarned: 18.0,
        txHash: undefined,
        createdAt: isoDaysAgo(21),
      },
      {
        _id: 'mock-5',
        userName: 'Mock User D',
        productName: 'Orgánico',
        amount: 7.5,
        pointsEarned: 22.5,
        txHash: undefined,
        createdAt: isoDaysAgo(35),
      },
    ]
  }, [])

  const reportBaseTransactions = recentTransactions.length > 0 ? recentTransactions : mockCollections
  const usingMockData = recentTransactions.length === 0 && mockCollections.length > 0

  const reportFilteredTransactions = useMemo(() => {
    if (reportTimeframe === 'all') return reportBaseTransactions

    const now = Date.now()
    const days =
      reportTimeframe === '7d' ? 7 : reportTimeframe === '30d' ? 30 : reportTimeframe === '90d' ? 90 : 30
    const cutoff = now - days * 24 * 60 * 60 * 1000

    return reportBaseTransactions.filter((t) => {
      const ts = new Date(t.createdAt).getTime()
      return Number.isFinite(ts) && ts >= cutoff
    })
  }, [reportBaseTransactions, reportTimeframe])

  const reportSummary = useMemo(() => {
    const byMaterial = new Map<
      string,
      { totalKg: number; totalPoints: number; collections: number }
    >()

    let totalKg = 0
    let totalPoints = 0
    const users = new Set<string>()

    for (const t of reportFilteredTransactions) {
      totalKg += Number(t.amount) || 0
      totalPoints += Number(t.pointsEarned) || 0
      if (t.userName) users.add(t.userName)

      const key = t.productName || 'Sin material'
      const current = byMaterial.get(key) || { totalKg: 0, totalPoints: 0, collections: 0 }
      current.totalKg += Number(t.amount) || 0
      current.totalPoints += Number(t.pointsEarned) || 0
      current.collections += 1
      byMaterial.set(key, current)
    }

    const rows = Array.from(byMaterial.entries())
      .map(([material, v]) => ({ material, ...v }))
      .sort((a, b) => b.totalKg - a.totalKg)

    return {
      totalKg,
      totalPoints,
      collections: reportFilteredTransactions.length,
      uniqueUsers: users.size,
      rows,
    }
  }, [reportFilteredTransactions])

  function escapeCSV(value: unknown) {
    const s = String(value ?? '')
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
    return s
  }

  function downloadTextFile(filename: string, content: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  function handleDownloadReport() {
    const header = ['Material', 'Total kg', 'Total puntos', 'Recolecciones']
    const lines = [
      header.join(','),
      ...reportSummary.rows.map((r) =>
        [
          escapeCSV(r.material),
          escapeCSV(r.totalKg.toFixed(2)),
          escapeCSV(r.totalPoints.toFixed(2)),
          escapeCSV(r.collections),
        ].join(',')
      ),
      [
        escapeCSV('TOTAL'),
        escapeCSV(reportSummary.totalKg.toFixed(2)),
        escapeCSV(reportSummary.totalPoints.toFixed(2)),
        escapeCSV(reportSummary.collections),
      ].join(','),
    ].join('\n')

    const suffix =
      reportTimeframe === 'all' ? 'all' : reportTimeframe === '7d' ? '7d' : reportTimeframe === '30d' ? '30d' : '90d'
    downloadTextFile(`reporte_resumen_${suffix}.csv`, lines, 'text/csv;charset=utf-8')
  }

  function handleDownloadHistory() {
    const sorted = [...reportFilteredTransactions].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )

    const header = ['Fecha', 'Usuario', 'Material', 'Cantidad_kg', 'Puntos', 'TxHash']
    const lines = [
      header.join(','),
      ...sorted.map((t) =>
        [
          escapeCSV(new Date(t.createdAt).toISOString()),
          escapeCSV(t.userName),
          escapeCSV(t.productName),
          escapeCSV(Number(t.amount).toFixed(2)),
          escapeCSV(Number(t.pointsEarned ?? 0).toFixed(2)),
          escapeCSV(t.txHash ?? ''),
        ].join(',')
      ),
    ].join('\n')

    const suffix =
      reportTimeframe === 'all' ? 'all' : reportTimeframe === '7d' ? '7d' : reportTimeframe === '30d' ? '30d' : '90d'
    downloadTextFile(`historial_recolecciones_${suffix}.csv`, lines, 'text/csv;charset=utf-8')
  }
  // --- END NEW ---

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login')
    }
    if (session?.user?.role === 'user') {
      router.push('/dashboard')
    }
  }, [status, session, router])

  useEffect(() => {
    async function loadProducts() {
      const res = await fetch('/api/products')
      if (res.ok) {
        const data = await res.json()
        setProducts(data)
      }
    }
    loadProducts()
  }, [])

  useEffect(() => {
    async function loadRecentTransactions() {
      if (!collectorId) return
      try {
        const res = await fetch(`/api/transactions?collectorId=${collectorId}`)
        if (res.ok) {
          const data: RecentTransaction[] = await res.json()
          setRecentTransactions(data)
        }
      } catch {
        // ignore silently, the message area already covers user feedback
      }
    }
    loadRecentTransactions()
  }, [collectorId])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setMessage({ type: '', text: '' })

    const res = await fetch('/api/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userWallet: formData.userWallet,
        productTypeId: formData.productTypeId,
        amount: parseFloat(formData.amount),
        collectorId,
      }),
    })

    setLoading(false)

    if (res.ok) {
      const transaction = await res.json()
      setMessage({
        type: 'success',
        text: `Registrado: ${transaction.amount}kg de ${transaction.productName} para ${transaction.userName}. Puntos: ${(transaction.pointsEarned ?? 0).toFixed(2)}`
      })
      setFormData({ userWallet: '', productTypeId: '', amount: '' })
      setRecentTransactions(prev => [transaction, ...prev])
      setCurrentPage(1)
    } else {
      const error = await res.json()
      setMessage({ type: 'error', text: error.error || 'Error al registrar' })
    }
  }

  if (status === 'loading') {
    return (
      <main className="loading-shell">
        <p className="loading-text">Cargando...</p>
      </main>
    )
  }

  if (!session || session.user?.role !== 'collector') {
    return null
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header collector-header">
        <h1 className="dashboard-logo">
          StarsBlocks <span className="collector-badge">Recolector</span>
        </h1>
        <div className="dashboard-user">
          <span>{session.user?.name}</span>
          <button onClick={() => signOut()} className="dashboard-logout">
            Cerrar sesión
          </button>
        </div>
      </header>

      <div className="dashboard-content">
        <section className="dashboard-section leaderboard-callout">
          <div>
            <h3>Ranking de ubicaciones</h3>
            <p>Consulta el leaderboard con las comunidades que más reciclan.</p>
          </div>
          <button
            type="button"
            className="leaderboard-button"
            onClick={() => router.push('/leaderboard')}
          >
            Ver leaderboard
          </button>
        </section>

        <section className="dashboard-section" aria-live="polite">
          <h2>Panel de Recolector</h2>
          <p>Email: {session.user?.email}</p>
        </section>

        {/* NEW: Report mock + timeframe selector + download buttons */}
        <section className="dashboard-section" aria-live="polite">
          <h3>
            Reporte y historial {usingMockData && (
              <span className="status-badge status-badge--confirmed" style={{ marginLeft: 8 }}>
                Usuarios C&L
              </span>
            )}
          </h3>
          <p>Resumen de recolecciones por material y exportación en CSV.</p>

          <div className="auth-row">
            <div className="collector-field">
              <label className="collector-label" htmlFor="reportTimeframe">
                Rango de tiempo
              </label>
              <select
                className="collector-select"
                id="reportTimeframe"
                value={reportTimeframe}
                onChange={(e) => setReportTimeframe(e.target.value as any)}
              >
                <option value="7d">Últimos 7 días</option>
                <option value="30d">Últimos 30 días</option>
                <option value="90d">Últimos 90 días</option>
                <option value="all">Todo el histórico</option>
              </select>
            </div>

            <div className="collector-field" style={{ alignSelf: 'end' }}>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="leaderboard-button"
                  onClick={handleDownloadReport}
                  disabled={reportFilteredTransactions.length === 0}
                >
                  Descargar reporte
                </button>
                <button
                  type="button"
                  className="leaderboard-button"
                  onClick={handleDownloadHistory}
                  disabled={reportFilteredTransactions.length === 0}
                >
                  Descargar historial
                </button>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 12 }}>
            <p>
              <strong>Total recolectado:</strong> {reportSummary.totalKg.toFixed(2)} kg ·{' '}
              <strong>Puntos:</strong> {reportSummary.totalPoints.toFixed(2)} ·{' '}
              <strong>Recolecciones:</strong> {reportSummary.collections} ·{' '}
              <strong>Usuarios únicos:</strong> {reportSummary.uniqueUsers}
            </p>
          </div>

          {reportSummary.rows.length === 0 ? (
            <p>No hay datos para el rango seleccionado.</p>
          ) : (
            <table className="transactions-table" aria-label="Resumen por material">
              <thead>
                <tr>
                  <th>Material</th>
                  <th>Total</th>
                  <th>Puntos</th>
                  <th>Recolecciones</th>
                </tr>
              </thead>
              <tbody>
                {reportSummary.rows.map((r) => (
                  <tr key={r.material}>
                    <td>{r.material}</td>
                    <td>{r.totalKg.toFixed(2)} kg</td>
                    <td>
                      <span className="status-badge status-badge--confirmed">
                        +{r.totalPoints.toFixed(2)}
                      </span>
                    </td>
                    <td>{r.collections}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        {/* END NEW */}

        <section className="dashboard-section" aria-live="polite">
          <h3>Registrar Recolección</h3>

          {message.text && (
            <p
              className={message.type === 'success' ? 'collector-success' : 'auth-error'}
              role={message.type === 'success' ? 'status' : 'alert'}
              aria-live="assertive"
            >
              {message.text}
            </p>
          )}

          <form onSubmit={handleSubmit} className="collector-form" aria-describedby="collector-form-instructions">
            <p id="collector-form-instructions" className="sr-only">
              Ingresa wallet del usuario, selecciona material y cantidad en kilogramos para registrar.
            </p>
            <div className="collector-field">
              <label className="collector-label" htmlFor="userWallet">
                Wallet del Usuario (NFC)
              </label>
              <input
                className="collector-input"
                type="text"
                id="userWallet"
                value={formData.userWallet}
                onChange={(e) => setFormData({ ...formData, userWallet: e.target.value })}
                required
                placeholder="0x742d35Cc..."
              />
            </div>

            <div className="auth-row">
              <div className="collector-field">
                <label className="collector-label" htmlFor="productTypeId">
                  Tipo de Material
                </label>
                <select
                  className="collector-select"
                  id="productTypeId"
                  value={formData.productTypeId}
                  onChange={(e) => setFormData({ ...formData, productTypeId: e.target.value })}
                  required
                >
                  <option value="">Seleccionar...</option>
                  {products.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="collector-field">
                <label className="collector-label" htmlFor="amount">
                  Cantidad (kg)
                </label>
                <input
                  className="collector-input"
                  type="number"
                  id="amount"
                  value={formData.amount}
                  onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                  required
                  min="0.1"
                  step="0.1"
                  placeholder="0.0"
                />
              </div>
            </div>

            <button type="submit" disabled={loading} className="collector-submit">
              {loading ? 'Procesando...' : 'Registrar Recolección'}
            </button>
          </form>
        </section>

        <section className="dashboard-section">
          <h3>Recolecciones recientes</h3>
          {recentTransactions.length === 0 ? (
            <p>No hay recolecciones recientes</p>
          ) : (
            <>
              <table className="transactions-table" aria-live="polite" aria-label="Recolecciones recientes">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Usuario</th>
                    <th>Material</th>
                    <th>Cantidad</th>
                    <th>Puntos</th>
                    <th>Blockchain</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTransactions
                    .slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
                    .map((t) => (
                      <tr key={t._id}>
                        <td>{new Date(t.createdAt).toLocaleString()}</td>
                        <td>{t.userName}</td>
                        <td>{t.productName}</td>
                        <td>{t.amount} kg</td>
                        <td>
                          <span className="status-badge status-badge--confirmed">
                            +{(t.pointsEarned ?? 0).toFixed(2)}
                          </span>
                        </td>
                        <td>
                          {t.txHash ? (
                            <a
                              href={`https://whatsonchain.com/tx/${t.txHash}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="tx-link"
                            >
                              Ver TX
                            </a>
                          ) : (
                            '-'
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {recentTransactions.length > itemsPerPage && (
                <div className="pagination">
                  <button
                    type="button"
                    className="pagination-btn"
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                  >
                    Anterior
                  </button>
                  <span className="pagination-info">
                    Página {currentPage} de {Math.ceil(recentTransactions.length / itemsPerPage)}
                  </span>
                  <button
                    type="button"
                    className="pagination-btn"
                    onClick={() => setCurrentPage(p => Math.min(Math.ceil(recentTransactions.length / itemsPerPage), p + 1))}
                    disabled={currentPage >= Math.ceil(recentTransactions.length / itemsPerPage)}
                  >
                    Siguiente
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  )
}
