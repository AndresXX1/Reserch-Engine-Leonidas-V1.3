const BASE = '/api'

async function request(method, path, body) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  }
  if (body) opts.body = JSON.stringify(body)
  const res = await fetch(BASE + path, opts)
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error(err.detail || 'Error desconocido')
  }
  return res.json()
}

export const api = {
  // Assets
  getAssets: () => request('GET', '/assets/'),
  createAsset: (data) => request('POST', '/assets/', data),
  getAssetSummary: (id) => request('GET', `/assets/${id}/summary`),
  verifyAssetData: (id, timeframe) => request('GET', `/assets/${id}/verify?timeframe=${timeframe}`),
  getAssetChart: (id, timeframe) => request('GET', `/assets/${id}/chart?timeframe=${timeframe}`),
  importCSV: (formData) =>
    fetch(BASE + '/assets/import-csv', { method: 'POST', body: formData })
      .then(r => r.ok ? r.json() : r.json().then(e => Promise.reject(new Error(e.detail)))),

  // MT5
  mt5Status: () => request('GET', '/mt5/status'),
  mt5Symbols: (search = '') => request('GET', `/mt5/symbols?search=${search}`),
  mt5Download: (data) => request('POST', '/mt5/download', data),

  // Research
  listResearches: () => request('GET', '/research/'),
  getResearch: (id) => request('GET', `/research/${id}`),
  runResearch: (data) => request('POST', '/research/run', data),
  deleteResearch: (id) => request('DELETE', `/research/${id}`),
  getResearchChart: (id) => request('GET', `/research/${id}/chart`),

  // Robustez multi-activo / multi-timeframe (misma condición corrida en
  // varios mercados para ver si el patrón se sostiene o es un caso puntual)
  runRobustness: (data) => request('POST', '/research/robustness/run', data),
  listRobustnessRuns: () => request('GET', '/research/robustness/runs'),
  getRobustnessRun: (id) => request('GET', `/research/robustness/runs/${id}`),
  deleteRobustnessRun: (id) => request('DELETE', `/research/robustness/runs/${id}`),

  // Calibración automática (contra implementación de referencia independiente,
  // sobre los mismos datos ya importados — no depende de TradingView ni de tipeo manual)
  listCalibratableIndicators: () => request('GET', '/calibration/indicators'),
  runCalibration: (data) => request('POST', '/calibration/run', data),
  listCalibrationRuns: () => request('GET', '/calibration/runs'),
  deleteCalibrationRun: (id) => request('DELETE', `/calibration/runs/${id}`),

  // Notas visuales opcionales (legacy, no valida el motor — ver docstring backend)
  listCalibrationNotes: () => request('GET', '/calibration/notes'),
  createCalibrationNote: (data) => request('POST', '/calibration/notes', data),
  deleteCalibrationNote: (id) => request('DELETE', `/calibration/notes/${id}`),
  lookupCalibrationNoteValue: ({ asset_id, timeframe, indicator, timestamp }) =>
    request('GET', `/calibration/notes/lookup?asset_id=${asset_id}&timeframe=${timeframe}&indicator=${indicator}&timestamp=${encodeURIComponent(timestamp)}`),
}
