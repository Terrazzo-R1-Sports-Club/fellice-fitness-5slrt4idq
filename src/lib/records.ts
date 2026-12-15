const BACKEND_URL = import.meta.env.VITE_POCKETBASE_URL

export async function createRecord(collection: string, data: Record<string, unknown>) {
  if (!BACKEND_URL) throw new Error('Backend do Skip não configurado')
  const response = await fetch(`${BACKEND_URL}/api/collections/${collection}/records`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!response.ok) {
    const errorText = await response.text().catch(() => '')
    throw new Error(`Falha ao salvar (${response.status}): ${errorText}`)
  }
  return response.json()
}

export async function updateRecord(
  collection: string,
  recordId: string,
  data: Record<string, unknown>,
) {
  if (!BACKEND_URL) throw new Error('Backend do Skip não configurado')
  const response = await fetch(`${BACKEND_URL}/api/collections/${collection}/records/${recordId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!response.ok) {
    const errorText = await response.text().catch(() => '')
    throw new Error(`Falha ao atualizar (${response.status}): ${errorText}`)
  }
  return response.json()
}
