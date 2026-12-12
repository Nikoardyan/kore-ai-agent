// Production deployments can override this value with VITE_API_BASE_URL.
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:18001').replace(/\/+$/, '')

async function parseResponse(response) {
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
        const detail = typeof data.detail === 'string'
            ? data.detail
            : Array.isArray(data.detail)
                ? 'Data yang dimasukkan tidak valid. Periksa kembali formulir.'
                : 'Permintaan gagal. Silakan coba lagi.'
        throw new Error(detail)
    }
    return data
}

function normalizeAuth(data) {
    return {
        token: data.token,
        user: {
            employeeId: data.user.employee_id,
            displayName: data.user.display_name || '',
            role: data.user.role || 'employee'
        }
    }
}

export async function fetchHealth() {
    const response = await fetch(`${API_BASE_URL}/health`)
    return await parseResponse(response)
}

export async function registerEmployee({ employeeId, displayName, password }) {
    const response = await fetch(`${API_BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            employee_id: employeeId,
            display_name: displayName || null,
            password
        })
    })
    return normalizeAuth(await parseResponse(response))
}

export async function loginEmployee({ employeeId, password }) {
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            employee_id: employeeId,
            password
        })
    })
    return normalizeAuth(await parseResponse(response))
}

export async function fetchAuthSession(token) {
    const response = await fetch(`${API_BASE_URL}/auth/session`, {
        headers: { Authorization: `Bearer ${token}` }
    })
    return normalizeAuth(await parseResponse(response))
}

function authHeaders(token, json = false) {
    return {
        ...(json ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${token}`
    }
}

export async function listChatSessions(token) {
    const response = await fetch(`${API_BASE_URL}/chats`, {
        headers: authHeaders(token)
    })
    return await parseResponse(response)
}

export async function createChatSession(token, session) {
    const response = await fetch(`${API_BASE_URL}/chats`, {
        method: 'POST',
        headers: authHeaders(token, true),
        body: JSON.stringify(session)
    })
    return await parseResponse(response)
}

export async function updateChatSession(token, sessionId, session) {
    const response = await fetch(`${API_BASE_URL}/chats/${encodeURIComponent(sessionId)}`, {
        method: 'PUT',
        headers: authHeaders(token, true),
        body: JSON.stringify(session)
    })
    return await parseResponse(response)
}

export async function deleteChatSession(token, sessionId) {
    const response = await fetch(`${API_BASE_URL}/chats/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
        headers: authHeaders(token)
    })
    return await parseResponse(response)
}

export async function sendMessage(message, userName, recentMessages = [], employeeId = null, token = '') {
    const response = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
            message,
            user_name: userName || null,
            employee_id: employeeId || null,
            // API hanya menerima role OpenAI-compatible; data identity dari client diabaikan backend.
            recent_messages: recentMessages.map(item => ({
                role: item.role === 'ai' ? 'assistant' : 'user',
                content: item.content,
                source: item.source || null
            }))
        })
    })
    return await parseResponse(response)
}
