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

  // Calibración
  listCalibration: () => request('GET', '/calibration/'),
  createCalibration: (data) => request('POST', '/calibration/', data),
  deleteCalibration: (id) => request('DELETE', `/calibration/${id}`),
  lookupCalibrationValue: ({ asset_id, timeframe, indicator, timestamp }) =>
    request('GET', `/calibration/lookup?asset_id=${asset_id}&timeframe=${timeframe}&indicator=${indicator}&timestamp=${encodeURIComponent(timestamp)}`),
}
