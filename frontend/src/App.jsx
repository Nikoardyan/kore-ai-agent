import { useEffect, useMemo, useRef, useState } from 'react'
import { marked } from 'marked'
import {
  API_BASE_URL,
  createChatSession,
  deleteChatSession,
  fetchAuthSession,
  listChatSessions,
  loginEmployee,
  registerEmployee,
  sendMessage,
  updateChatSession
} from './backendClient'
import {
  ArrowRightIcon,
  ArrowUpIcon,
  CloseIcon,
  CopyIcon,
  DatabaseIcon,
  DownloadIcon,
  FileTextIcon,
  FlagIcon,
  KoreLogoSvg,
  LogOutIcon,
  MenuIcon,
  MessageIcon,
  PlusIcon,
  RefreshIcon,
  RouteIcon,
  SearchIcon,
  ShareIcon,
  ShieldCheckIcon,
  SparkleIcon,
  ThumbUpIcon
} from './Icons'
import './App.css'

marked.setOptions({
  gfm: true,
  breaks: true
})

// Starter questions cover common employee workflows.
const employeeStarterCards = [
  {
    id: 'db',
    tag: 'Personal data',
    prompt: 'How many days of leave do I have left?',
    hint: 'Check your current leave balance',
    tone: 'blue'
  },
  {
    id: 'rag',
    tag: 'Policy documents',
    prompt: 'What is the company work-from-home policy?',
    hint: 'Find the relevant internal policy',
    tone: 'neutral'
  },
  {
    id: 'history',
    tag: 'Operations',
    prompt: 'Show my overtime history',
    hint: 'Review recorded hours and request status',
    tone: 'neutral'
  }
]

const hrStarterCards = [
  {
    id: 'employees',
    tag: 'People',
    prompt: 'Show employees in the Human Resources department.',
    hint: 'Review employee records available to HR',
    tone: 'blue'
  },
  {
    id: 'policy',
    tag: 'Policy documents',
    prompt: 'What is the company work-from-home policy?',
    hint: 'Find the relevant internal policy',
    tone: 'neutral'
  },
  {
    id: 'tickets',
    tag: 'Operations',
    prompt: 'Show unresolved IT support tickets.',
    hint: 'Review open support requests',
    tone: 'neutral'
  }
]

function getStarterCards(role) {
  return ['hr', 'admin'].includes((role || '').toLowerCase())
    ? hrStarterCards
    : employeeStarterCards
}

function getRoleLabel(role) {
  return ['hr', 'admin'].includes((role || '').toLowerCase())
    ? 'HR Admin'
    : 'Employee'
}

function getGreeting() {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 11) return 'Good morning'
  if (hour >= 11 && hour < 15) return 'Good afternoon'
  if (hour >= 15 && hour < 18) return 'Good evening'
  return 'Welcome back'
}

const STORAGE_KEY = 'kore-ai-chat-state-v5'
const LEGACY_STORAGE_KEY = 'nexus-core-chat-state-v5'
const USER_STORAGE_PREFIX = 'kore-ai-chat-state-v6:'
const STORAGE_VERSION = 6
const AUTH_TOKEN_KEY = 'kore-ai-session-token-v1'
const ALLOW_SELF_REGISTRATION = import.meta.env.VITE_ALLOW_SELF_REGISTRATION !== 'false'
const defaultChatHistory = [{ id: 1, title: 'New chat' }]
const defaultMessagesByChat = { 1: [] }

function getUserStorageKey(employeeId) {
  return `${USER_STORAGE_PREFIX}${(employeeId || '').trim().toLowerCase()}`
}

function createLogoMark(size = 17) {
  return (
    <span className="logo-mark" aria-hidden="true">
      <KoreLogoSvg size={size} />
    </span>
  )
}

function inferSourceFromContent(content, source) {
  const normalizedSource = (source || '').toLowerCase()
  const normalizedContent = (content || '').toLowerCase()

  if (
    normalizedSource.includes('sqlite') ||
    normalizedSource.includes('database') ||
    normalizedContent.includes('data cuti dari database') ||
    normalizedContent.includes('data pegawai dari database') ||
    normalizedContent.includes('tiket dari database')
  ) {
    return source && source !== 'Unknown source' ? source : 'SQLite database'
  }

  if (
    normalizedSource.includes('conversation') ||
    normalizedSource.includes('problem solving') ||
    normalizedContent.includes('langkah solusi')
  ) {
    return source && source !== 'Unknown source' ? source : 'Problem solving'
  }

  return source || 'Unknown source'
}

function normalizeStoredMessage(message) {
  if (!message || typeof message !== 'object') {
    return null
  }

  if (message.role === 'user') {
    return {
      role: 'user',
      content: message.content || '',
      time: displayTime(message.time)
    }
  }

  return {
    role: 'ai',
    content: message.content || '',
    source: inferSourceFromContent(message.content, message.source),
    citations: Array.isArray(message.citations) ? message.citations : [],
    toolRun: Boolean(message.toolRun),
    agentSteps: Array.isArray(message.agentSteps) ? message.agentSteps : [],
    time: displayTime(message.time),
    liked: Boolean(message.liked),
    flagged: Boolean(message.flagged),
    streaming: false
  }
}

function displayTime(value) {
  if (value === 'Baru Saja') return 'Just now'
  if (value === 'Tersimpan') return 'Saved'
  return value || 'Saved'
}

function displayChatTitle(value) {
  if (!value || value === 'Percakapan Baru') return 'New chat'
  return value
}

function normalizeMessagesByChat(messagesByChat) {
  if (!messagesByChat || typeof messagesByChat !== 'object') {
    return defaultMessagesByChat
  }

  return Object.fromEntries(
    Object.entries(messagesByChat).map(([chatId, messages]) => [
      chatId,
      Array.isArray(messages)
        ? messages.map(normalizeStoredMessage).filter(Boolean)
        : []
    ])
  )
}

function loadSavedState(employeeId = '') {
  try {
    const userStorageKey = employeeId ? getUserStorageKey(employeeId) : ''
    let rawState = userStorageKey ? window.localStorage.getItem(userStorageKey) : null
    if (!rawState) {
      const legacyKey = window.localStorage.getItem(STORAGE_KEY)
        ? STORAGE_KEY
        : LEGACY_STORAGE_KEY
      rawState = window.localStorage.getItem(legacyKey)
      if (rawState && userStorageKey) {
        window.localStorage.setItem(userStorageKey, rawState)
        window.localStorage.removeItem(legacyKey)
      }
    }
    if (!rawState) {
      return null
    }

    const savedState = JSON.parse(rawState)
    const chatHistory = Array.isArray(savedState.chatHistory) && savedState.chatHistory.length > 0
      ? savedState.chatHistory.map(chat => ({ ...chat, title: displayChatTitle(chat.title) }))
      : defaultChatHistory

    return {
      chatHistory,
      messagesByChat: normalizeMessagesByChat(savedState.messagesByChat),
      activeChatId: savedState.activeChatId || chatHistory[0].id,
      input: savedState.input || '',
      userName: savedState.userName || '',
    }
  } catch {
    return null
  }
}

function normalizeRemoteSession(session) {
  const createdAt = Number(session.created_at || 0) * 1000
  const savedTime = createdAt
    ? new Date(createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : 'Saved'
  return {
    chat: {
      id: session.id,
      serverId: session.id,
      title: displayChatTitle(session.title) || 'Untitled conversation',
      createdAt
    },
    messages: (session.messages || []).map(message => ({
      role: message.role === 'assistant' ? 'ai' : 'user',
      content: message.content || '',
      source: message.source || '',
      citations: Array.isArray(message.citations) ? message.citations : [],
      time: displayTime(message.time || savedTime),
      liked: Boolean(message.liked),
      flagged: Boolean(message.flagged),
      streaming: false
    }))
  }
}

function serializeSessionMessages(messages) {
  return messages
    .filter(message => message && (message.role === 'user' || message.role === 'ai'))
    .slice(-50)
    .map(message => ({
      role: message.role === 'ai' ? 'assistant' : 'user',
      content: (message.content || '').slice(0, 20_000),
      source: (message.source || '').slice(0, 256) || null,
      citations: (message.citations || []).slice(0, 3).map(citation => ({
        source: (citation.source || 'Document').slice(0, 256),
        page: Number.isInteger(citation.page) ? citation.page : null,
        excerpt: (citation.excerpt || '').slice(0, 600)
      })),
      time: (message.time || '').slice(0, 64) || null,
      liked: Boolean(message.liked),
      flagged: Boolean(message.flagged)
    }))
}

function extractUserName(message) {
  const lowerMessage = message.toLowerCase()
  if (
    lowerMessage.includes('nama saya siapa') ||
    lowerMessage.includes('nama aku siapa') ||
    lowerMessage.includes('namaku siapa')
  ) {
    return ''
  }

  const patterns = [
    /\b(?:nama saya|nama aku|nama gue|nama gua|namaku|panggil saya|panggil aku|panggil gue|panggil gua)\s+(?:adalah\s+)?([A-Za-z][A-Za-z\s]{1,40})/i,
    /\b(?:i am|my name is|call me)\s+([A-Za-z][A-Za-z\s]{1,40})/i
  ]

  for (const pattern of patterns) {
    const match = message.match(pattern)
    if (!match) continue

    const name = match[1]
      .split(/[,.!?]/)[0]
      .replace(/\b(dan|ya|nih|dong|tolong|inget|ingat)\b.*$/i, '')
      .trim()

    if (name) {
      return name
        .split(/\s+/)
        .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
        .join(' ')
    }
  }

  return ''
}

function getResponseMeta(source, content = '') {
  const inferredSource = inferSourceFromContent(content, source)
  const normalizedSource = inferredSource.toLowerCase()
  const normalizedContent = (content || '').toLowerCase()

  if (
    normalizedSource.includes('sqlite') ||
    normalizedSource.includes('database') ||
    normalizedContent.includes('data cuti dari database') ||
    normalizedContent.includes('data pegawai dari database') ||
    normalizedContent.includes('tiket dari database')
  ) {
    return {
      mode: 'Database Query',
      status: 'Database lookup completed',
      checks: ['Reading the operational database', 'Retrieving matching records']
    }
  }

  if (normalizedSource.includes('conversation') || normalizedSource.includes('problem solving')) {
    return {
      mode: 'Conversation Mode',
      status: 'Conversation response completed',
      checks: ['Reviewing the conversation context', 'Preparing a response']
    }
  }

  return {
    mode: 'PDF Retrieval',
    status: 'PDF lookup completed',
    checks: ['Searching the policy library', 'Preparing a source-based response']
  }
}

function formatTranscript(chatTitle, messages) {
  const lines = messages.map(
    message => `${message.role === 'user' ? 'You' : 'KORE AI'}: ${message.content}`
  )
  return `${chatTitle}\n\n${lines.join('\n\n')}`
}

function App() {
  const savedState = useMemo(() => loadSavedState(), [])
  const previewParams = new URLSearchParams(window.location.search)
  const isChatPreview = import.meta.env.DEV && previewParams.get('preview') === 'chat'
  const previewRole = ['hr', 'admin'].includes((previewParams.get('role') || '').toLowerCase())
    ? previewParams.get('role').toLowerCase()
    : 'employee'
  const [authToken, setAuthToken] = useState(() => window.localStorage.getItem(AUTH_TOKEN_KEY) || '')
  const [currentUser, setCurrentUser] = useState(() => isChatPreview ? {
    employeeId: 'PREVIEW-001',
    displayName: 'Preview User',
    role: previewRole
  } : null)
  const [authChecking, setAuthChecking] = useState(Boolean(window.localStorage.getItem(AUTH_TOKEN_KEY)))
  const [historyReadyFor, setHistoryReadyFor] = useState(isChatPreview ? 'preview-001' : '')
  const [authMode, setAuthMode] = useState('login')
  const [authSubmitting, setAuthSubmitting] = useState(false)
  const [authForm, setAuthForm] = useState({
    employeeId: '',
    displayName: '',
    password: '',
    confirmPassword: ''
  })
  const [authError, setAuthError] = useState('')
  const [input, setInput] = useState(savedState?.input || '')
  const [userName, setUserName] = useState(savedState?.userName || '')
  const [loadingChatId, setLoadingChatId] = useState(null)
  const [chatHistory, setChatHistory] = useState(savedState?.chatHistory || defaultChatHistory)
  const [messagesByChat, setMessagesByChat] = useState(savedState?.messagesByChat || defaultMessagesByChat)
  const [activeChatId, setActiveChatId] = useState(savedState?.activeChatId || 1)
  const [isToolPanelOpen, setIsToolPanelOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [connectionStatus, setConnectionStatus] = useState('idle')
  const [editingChatId, setEditingChatId] = useState(null)
  const [editingTitle, setEditingTitle] = useState('')
  const [toast, setToast] = useState(null)
  const syncingChatIdsRef = useRef(new Set())
  const activeEmployeeIdRef = useRef('')
  const messagesEndRef = useRef(null)
  const textareaRef = useRef(null)
  const toastTimerRef = useRef(null)

  const messages = messagesByChat[activeChatId] || []
  const isLoading = loadingChatId === activeChatId
  const workspaceName = currentUser?.displayName || currentUser?.employeeId || 'Engineer Workspace'
  const roleLabel = getRoleLabel(currentUser?.role)
  const starterCards = getStarterCards(currentUser?.role)

  const activeChat = useMemo(
    () => chatHistory.find(chat => chat.id === activeChatId),
    [activeChatId, chatHistory]
  )

  const filteredHistory = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return chatHistory
    return chatHistory.filter(chat => chat.title.toLowerCase().includes(query))
  }, [chatHistory, searchQuery])

  useEffect(() => {
    setMessagesByChat(prev => normalizeMessagesByChat(prev))
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading, activeChatId])

  useEffect(() => {
    if (!chatHistory.some(chat => chat.id === activeChatId)) {
      setActiveChatId(chatHistory[0]?.id || 1)
    }
  }, [activeChatId, chatHistory])

  useEffect(() => {
    if (!textareaRef.current) return
    textareaRef.current.style.height = 'auto'
    textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 160)}px`
  }, [input])

  useEffect(() => {
    const employeeId = currentUser?.employeeId?.trim().toLowerCase()
    if (!employeeId || historyReadyFor !== employeeId) return

    window.localStorage.setItem(
      getUserStorageKey(employeeId),
      JSON.stringify({
        chatHistory,
        messagesByChat: normalizeMessagesByChat(messagesByChat),
        activeChatId,
        input,
        userName,
        storageVersion: STORAGE_VERSION
      })
    )
  }, [chatHistory, messagesByChat, activeChatId, input, userName, currentUser, historyReadyFor])

  useEffect(() => () => clearTimeout(toastTimerRef.current), [])

  useEffect(() => {
    if (isChatPreview) {
      setAuthChecking(false)
      return undefined
    }

    if (!authToken) {
      setAuthChecking(false)
      return undefined
    }

    let cancelled = false
    setAuthChecking(true)
    fetchAuthSession(authToken)
      .then(({ token, user }) => {
        if (cancelled) return
        window.localStorage.setItem(AUTH_TOKEN_KEY, token)
        setAuthToken(token)
        setCurrentUser(user)
        setUserName(user.displayName || user.employeeId)
      })
      .catch(() => {
        if (cancelled) return
        window.localStorage.removeItem(AUTH_TOKEN_KEY)
        setAuthToken('')
        setCurrentUser(null)
      })
      .finally(() => {
        if (!cancelled) setAuthChecking(false)
      })

    return () => {
      cancelled = true
    }
  }, [authToken, isChatPreview])

  useEffect(() => {
    const employeeId = currentUser?.employeeId?.trim()
    const normalizedEmployeeId = employeeId?.toLowerCase()
    activeEmployeeIdRef.current = normalizedEmployeeId || ''
    if (!employeeId || !authToken || isChatPreview) return undefined

    let cancelled = false
    setHistoryReadyFor('')
    const localState = loadSavedState(employeeId)
    const localHistory = localState?.chatHistory || defaultChatHistory
    const localMessages = localState?.messagesByChat || defaultMessagesByChat
    setChatHistory(localHistory)
    setMessagesByChat(localMessages)
    setActiveChatId(localState?.activeChatId || localHistory[0]?.id || 1)
    setInput(localState?.input || '')
    setUserName(localState?.userName || currentUser.displayName || employeeId)

    listChatSessions(authToken)
      .then(sessions => {
        if (cancelled) return
        const remoteSessions = sessions.map(normalizeRemoteSession)
        const remoteIds = new Set(remoteSessions.map(({ chat }) => chat.id))
        const localOnly = localHistory.filter(chat => {
          const chatMessages = localMessages[chat.id] || []
          return chatMessages.length > 0 && (!chat.serverId || !remoteIds.has(chat.serverId))
        }).map(chat => ({ ...chat, serverId: undefined }))
        const remoteHistory = remoteSessions.map(({ chat }) => chat)
        const remoteMessages = Object.fromEntries(
          remoteSessions.map(({ chat, messages }) => [chat.id, messages])
        )
        const mergedHistory = [...localOnly, ...remoteHistory]
        const nextHistory = mergedHistory.length > 0
          ? mergedHistory
          : [{ id: Date.now(), title: 'New chat' }]
        const nextMessages = { ...localMessages, ...remoteMessages }
        const preferredActiveId = localState?.activeChatId
        const nextActiveId = nextHistory.some(chat => chat.id === preferredActiveId)
          ? preferredActiveId
          : nextHistory[0].id

        setChatHistory(nextHistory)
        setMessagesByChat(nextMessages)
        setActiveChatId(nextActiveId)
        setHistoryReadyFor(normalizedEmployeeId)
      })
      .catch(() => {
        if (cancelled) return
        setHistoryReadyFor(normalizedEmployeeId)
      })

    return () => {
      cancelled = true
    }
  }, [authToken, currentUser?.employeeId, isChatPreview])

  useEffect(() => {
    const employeeId = currentUser?.employeeId?.trim()
    const normalizedEmployeeId = employeeId?.toLowerCase()
    if (
      !employeeId ||
      !authToken ||
      isChatPreview ||
      historyReadyFor !== normalizedEmployeeId
    ) return undefined

    const timeout = setTimeout(async () => {
      for (const chat of chatHistory) {
        const messages = serializeSessionMessages(messagesByChat[chat.id] || [])
        if (!messages.length) continue

        const pendingKey = `${normalizedEmployeeId}:${chat.id}`
        if (syncingChatIdsRef.current.has(pendingKey)) continue
        syncingChatIdsRef.current.add(pendingKey)
        try {
          const payload = { title: chat.title.slice(0, 120) || 'Untitled conversation', messages }
          const savedSession = chat.serverId
            ? await updateChatSession(authToken, chat.serverId, payload)
            : await createChatSession(authToken, payload)
          if (activeEmployeeIdRef.current !== normalizedEmployeeId) continue

          if (!chat.serverId) {
            setChatHistory(previous => previous.map(item => item.id === chat.id
              ? { ...item, id: savedSession.id, serverId: savedSession.id, createdAt: savedSession.created_at * 1000 }
              : item))
            setMessagesByChat(previous => {
              const next = { ...previous, [savedSession.id]: previous[chat.id] || [] }
              if (savedSession.id !== chat.id) delete next[chat.id]
              return next
            })
            setActiveChatId(previous => previous === chat.id ? savedSession.id : previous)
          }
        } catch {
          // Keep the local copy; the next edit will retry syncing it.
        } finally {
          syncingChatIdsRef.current.delete(pendingKey)
        }
      }
    }, 500)

    return () => clearTimeout(timeout)
  }, [chatHistory, messagesByChat, authToken, currentUser?.employeeId, historyReadyFor, isChatPreview])

  const updateAuthForm = (field, value) => {
    setAuthError('')
    setAuthForm(prev => ({ ...prev, [field]: value }))
  }

  const switchAuthMode = (modeName) => {
    if (modeName === 'register' && !ALLOW_SELF_REGISTRATION) return
    setAuthMode(modeName)
    setAuthError('')
  }

  const showToast = (text) => {
    clearTimeout(toastTimerRef.current)
    setToast({ id: Date.now(), text })
    toastTimerRef.current = setTimeout(() => setToast(null), 2600)
  }

  const handleLogin = async (event) => {
    event.preventDefault()
    const employeeId = authForm.employeeId.trim()
    const password = authForm.password

    if (!employeeId || !password) {
      setAuthError('Employee ID and password are required.')
      return
    }

    setAuthSubmitting(true)
    try {
      const { token, user } = await loginEmployee({ employeeId, password })
      window.localStorage.setItem(AUTH_TOKEN_KEY, token)
      setAuthToken(token)
      setCurrentUser(user)
      setUserName(user.displayName || user.employeeId)
      setAuthForm({ employeeId: '', displayName: '', password: '', confirmPassword: '' })
      showToast(`Signed in as ${user.employeeId}`)
    } catch {
      setAuthError('Unable to sign in. Check your credentials and try again.')
    } finally {
      setAuthSubmitting(false)
    }
  }

  const handleRegister = async (event) => {
    event.preventDefault()
    const employeeId = authForm.employeeId.trim()
    const displayName = authForm.displayName.trim()
    const password = authForm.password
    const confirmPassword = authForm.confirmPassword

    if (!employeeId || !password || !confirmPassword) {
      setAuthError('Employee ID, password, and password confirmation are required.')
      return
    }

    if (password.length < 8) {
      setAuthError('Password must be at least 8 characters.')
      return
    }

    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.')
      return
    }

    setAuthSubmitting(true)
    try {
      const { token, user } = await registerEmployee({ employeeId, displayName, password })
      window.localStorage.setItem(AUTH_TOKEN_KEY, token)
      setAuthToken(token)
      setCurrentUser(user)
      setUserName(user.displayName || user.employeeId)
      setAuthForm({ employeeId: '', displayName: '', password: '', confirmPassword: '' })
      showToast('KORE AI account created')
    } catch {
      setAuthError('Unable to create your account. Check your details and try again.')
    } finally {
      setAuthSubmitting(false)
    }
  }

  const handleLogout = () => {
    window.localStorage.removeItem(AUTH_TOKEN_KEY)
    setAuthToken('')
    setCurrentUser(null)
    setAuthMode('login')
    setAuthForm({ employeeId: '', displayName: '', password: '', confirmPassword: '' })
    setAuthError('')
    setChatHistory(defaultChatHistory)
    setMessagesByChat(defaultMessagesByChat)
    setActiveChatId(1)
    setInput('')
    setHistoryReadyFor('')
    showToast('Signed out')
  }

  const appendMessageToChat = (chatId, message) => {
    setMessagesByChat(prev => ({
      ...prev,
      [chatId]: [...(prev[chatId] || []), message]
    }))
  }

  const updateMessageAt = (chatId, index, updater) => {
    setMessagesByChat(prev => ({
      ...prev,
      [chatId]: (prev[chatId] || []).map((message, messageIndex) =>
        messageIndex === index ? updater(message) : message
      )
    }))
  }

  const updateCurrentChatTitle = (chatId, message) => {
    if ((messagesByChat[chatId] || []).length > 0) return

    setChatHistory(prev =>
      prev.map(chat =>
        chat.id === chatId
          ? { ...chat, title: message.slice(0, 44) + (message.length > 44 ? '...' : '') }
          : chat
      )
    )
  }

  const handleSend = async (message = input) => {
    const trimmedMessage = message.trim()
    if (!trimmedMessage || loadingChatId) return

    const chatId = activeChatId
    const detectedName = extractUserName(trimmedMessage)
    const rememberedName = detectedName || userName
    const recentMessages = (messagesByChat[chatId] || [])
      .slice(-8)
      .map(messageItem => ({
        role: messageItem.role,
        content: messageItem.content,
        source: messageItem.source || ''
      }))

    if (detectedName) {
      setUserName(detectedName)
    }

    appendMessageToChat(chatId, {
      role: 'user',
      content: trimmedMessage,
      time: 'Just now'
    })
    setInput('')
    setIsToolPanelOpen(false)
    setLoadingChatId(chatId)
    updateCurrentChatTitle(chatId, trimmedMessage)

    if (isChatPreview) {
      const isPolicyQuestion = /wfh|work.from.home|policy|rules|sop|documents/i.test(trimmedMessage)
      setConnectionStatus('online')
      appendMessageToChat(chatId, {
        role: 'ai',
        content: isPolicyQuestion
          ? 'Preview answer: the company follows its internal work-from-home policy. Open the citation to view a sample excerpt.'
          : 'This is a UI preview response. No live data is used in preview mode.',
        source: isPolicyQuestion ? 'PDF preview' : 'Conversation preview',
        citations: isPolicyQuestion
          ? [{
              source: 'Example WFH Policy.pdf',
              page: 4,
              excerpt: 'Employees may request a remote work arrangement with manager approval and in accordance with team requirements.'
            }]
          : [],
        time: 'Preview',
        liked: false,
        flagged: false,
        streaming: true
      })
      setLoadingChatId(null)
      return
    }

    try {
      const response = await sendMessage(
        trimmedMessage,
        rememberedName,
        recentMessages,
        currentUser?.employeeId,
        authToken
      )
      const responseMeta = getResponseMeta(response.source)
      setConnectionStatus('online')
      appendMessageToChat(chatId, {
        role: 'ai',
        mode: responseMeta.mode,
        status: responseMeta.status,
        checks: responseMeta.checks,
        content: response.reply,
        source: response.source,
        citations: Array.isArray(response.citations) ? response.citations : [],
        agentSteps: Array.isArray(response.agent_steps) ? response.agent_steps : [],
        toolRun: Array.isArray(response.agent_steps) && response.agent_steps.length > 0,
        time: 'Just now',
        liked: false,
        flagged: false,
        streaming: true
      })
    } catch {
      setConnectionStatus('offline')
      appendMessageToChat(chatId, {
        role: 'ai',
        mode: 'System Notice',
        status: 'Backend connection failed',
        checks: [`Checking API endpoint ${API_BASE_URL}/chat`],
        content: `The server did not respond. Make sure the FastAPI backend is running at ${API_BASE_URL}.`,
        source: 'System status',
        time: 'Just now',
        liked: false,
        flagged: false,
        streaming: true
      })
    } finally {
      setLoadingChatId(null)
    }
  }

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      handleSend()
    }
  }

  const handleNewChat = () => {
    const newId = Date.now()
    setChatHistory(prev => [{ id: newId, title: 'New chat', createdAt: Date.now() }, ...prev])
    setMessagesByChat(prev => ({ ...prev, [newId]: [] }))
    setActiveChatId(newId)
    setInput('')
    setIsToolPanelOpen(false)
    setMobileMenuOpen(false)
  }

  const handleHistoryClick = (chatId) => {
    if (editingChatId === chatId) return
    setActiveChatId(chatId)
    setInput('')
    setIsToolPanelOpen(false)
    setMobileMenuOpen(false)
  }

  const handleToolPrompt = (prompt) => {
    setInput(prompt)
    setIsToolPanelOpen(false)
  }

  const handleStartRename = (chat, event) => {
    event.stopPropagation()
    setEditingChatId(chat.id)
    setEditingTitle(chat.title)
  }

  const commitRename = () => {
    const trimmedTitle = editingTitle.trim()
    if (trimmedTitle) {
      setChatHistory(prev =>
        prev.map(chat => (chat.id === editingChatId ? { ...chat, title: trimmedTitle } : chat))
      )
    }
    setEditingChatId(null)
  }

  const handleDeleteChat = (chatId, event) => {
    event.stopPropagation()
    const deletedChat = chatHistory.find(chat => chat.id === chatId)
    setChatHistory(prev => {
      const next = prev.filter(chat => chat.id !== chatId)
      return next.length > 0 ? next : [{ id: Date.now(), title: 'New chat' }]
    })
    setMessagesByChat(prev => {
      const next = { ...prev }
      delete next[chatId]
      return next
    })
    if (deletedChat?.serverId && authToken && !isChatPreview) {
      deleteChatSession(authToken, deletedChat.serverId).catch(() => {
        showToast('The chat was removed locally, but could not sync to your account.')
      })
    }
    showToast('Conversation deleted')
  }

  const handleShareSession = async () => {
    if (!messages.length) {
      showToast('There is no conversation to share yet.')
      return
    }
    const text = formatTranscript(activeChat?.title || 'Conversation', messages)
    try {
      await navigator.clipboard.writeText(text)
      showToast('Conversation copied to clipboard')
    } catch {
      showToast('Unable to copy the conversation')
    }
  }

  const handleDownloadSession = () => {
    if (!messages.length) {
      showToast('There is no conversation to download yet.')
      return
    }
    const text = formatTranscript(activeChat?.title || 'Conversation', messages)
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${(activeChat?.title || 'conversation').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.txt`
    link.click()
    URL.revokeObjectURL(url)
    showToast('Conversation downloaded')
  }

  const handleCopyMessage = async (content) => {
    try {
      await navigator.clipboard.writeText(content)
      showToast('Message copied')
    } catch {
      showToast('Unable to copy the message')
    }
  }

  const handleRegenerate = (chatId, index) => {
    const chatMessages = messagesByChat[chatId] || []
    let precedingUserContent = null
    for (let i = index - 1; i >= 0; i -= 1) {
      if (chatMessages[i].role === 'user') {
        precedingUserContent = chatMessages[i].content
        break
      }
    }
    if (precedingUserContent) {
      handleSend(precedingUserContent)
    }
  }

  const handleToggleLike = (chatId, index) => {
    updateMessageAt(chatId, index, message => ({
      ...message,
      liked: !message.liked,
      flagged: message.liked ? message.flagged : false
    }))
  }

  const handleToggleFlag = (chatId, index) => {
    updateMessageAt(chatId, index, message => ({
      ...message,
      flagged: !message.flagged,
      liked: message.flagged ? message.liked : false
    }))
    if (!messages[index]?.flagged) {
      showToast('Response flagged for review')
    }
  }

  const handleDoneStreaming = (chatId, index) => {
    updateMessageAt(chatId, index, message => ({ ...message, streaming: false }))
  }

  if (authChecking) {
    return (
      <div className="auth-page">
        <main className="auth-main auth-loading">
          {createLogoMark()}
          <p>Checking your KORE AI session…</p>
        </main>
      </div>
    )
  }

  if (!currentUser) {
    return (
      <>
      <AuthScreen
          mode={authMode}
          form={authForm}
          error={authError}
          submitting={authSubmitting}
          onChange={updateAuthForm}
          onModeChange={switchAuthMode}
          onLogin={handleLogin}
        onRegister={handleRegister}
        allowSelfRegistration={ALLOW_SELF_REGISTRATION}
        />
        {toast && (
          <div className="toast" key={toast.id} role="status">
            {toast.text}
          </div>
        )}
      </>
    )
  }

  return (
    <div className="agent-shell">
      {mobileMenuOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}
        <aside className={`agent-sidebar${mobileMenuOpen ? ' mobile-open' : ''}`} aria-label="KORE AI navigation">
        <div className="sidebar-brand">
          {createLogoMark()}
          <div className="brand-copy">
            <h1>KORE AI</h1>
            <span>Internal Workspace</span>
          </div>
        </div>

        <button className="primary-action" type="button" onClick={handleNewChat}>
          <PlusIcon size={15} />
          <span>New Chat</span>
        </button>

        <label className="search-box">
          <SearchIcon size={14} />
          <input
            placeholder="Search conversations"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
        </label>

        <nav className="session-list">
          <p className="label-text">CHAT HISTORY</p>
          {filteredHistory.map(chat => (
            <div
              key={chat.id}
              className={`session-item${chat.id === activeChatId ? ' active' : ''}`}
              onClick={() => handleHistoryClick(chat.id)}
            >
              <span className="session-icon"><MessageIcon size={13} /></span>
              {editingChatId === chat.id ? (
                <input
                  className="session-rename-input"
                  value={editingTitle}
                  autoFocus
                  onChange={(event) => setEditingTitle(event.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') commitRename()
                    if (event.key === 'Escape') setEditingChatId(null)
                  }}
                  onClick={(event) => event.stopPropagation()}
                />
              ) : (
                <span className="session-title" onDoubleClick={(event) => handleStartRename(chat, event)}>
                  {chat.title}
                </span>
              )}
              <button
                type="button"
                className="session-delete"
                aria-label="Delete conversation"
                onClick={(event) => handleDeleteChat(chat.id, event)}
              >
                <CloseIcon size={13} />
              </button>
            </div>
          ))}
          {filteredHistory.length === 0 && <p className="empty-hint">No conversations found.</p>}
          {chatHistory.length === 1 && !(messagesByChat[chatHistory[0].id] || []).length && (
            <p className="empty-hint">Your conversations will appear here.</p>
          )}

        </nav>

        <div className="sidebar-status">
          <div className="status-user">
            <span className="profile-avatar">{currentUser.employeeId.slice(0, 2).toUpperCase()}</span>
            <span className="profile-copy">
              <strong>{workspaceName}</strong>
              <span>{currentUser.employeeId}</span>
            </span>
          </div>
          <div className="security-meta">
            <span>Role: {roleLabel}</span>
            <span className="guard-active"><i aria-hidden="true" /> Prompt Guard: Active</span>
          </div>
          <button className="logout-button" type="button" onClick={handleLogout}>
            <LogOutIcon size={14} /> Sign out
          </button>
        </div>
      </aside>

      <main className="agent-main">
        <header className="agent-topbar">
          <div className="topbar-title">
            <button
              type="button"
              className="mobile-sidebar-toggle"
              aria-label="Buka menu navigasi"
              onClick={() => setMobileMenuOpen(prev => !prev)}
            >
              <MenuIcon size={18} />
            </button>
            <h2>{activeChat?.title || 'New chat'}</h2>
            <span className="engine-badge">
              <RouteIcon size={12} /> Auto-Router: DB · RAG · Chat
            </span>
            <span className={`status-pill ${connectionStatus}`}>
              <span className="live-dot" />
              {connectionStatus === 'online' ? 'Live' : connectionStatus === 'offline' ? 'Offline' : 'Standby'}
            </span>
          </div>
          <div className="topbar-actions">
            <button className="utility-button" type="button" onClick={handleShareSession}>
              <ShareIcon size={13} /> Share
            </button>
            <button className="icon-button" type="button" aria-label="Download conversation" onClick={handleDownloadSession}>
              <DownloadIcon size={15} />
            </button>
          </div>
        </header>

        <section className="conversation-panel" aria-label="KORE AI conversation">
          {messages.length > 0 && (
            <div className="date-divider">
              <span>TODAY</span>
            </div>
          )}

          {messages.length === 0 ? (
            <div className="empty-state">
              <div className="empty-orb">{createLogoMark(22)}</div>
              <h2>{getGreeting()}, {workspaceName}.</h2>
              <p>Find answers in company data and internal policies. Start with a suggested question or type your request below.</p>
              <div className="empty-prompts-grid">
                {starterCards.map(card => (
                  <button
                    key={card.id}
                    type="button"
                    className="starter-card"
                    onClick={() => handleSend(card.prompt)}
                  >
                    <div className="starter-card-head">
                      <span className={`icon-tile ${card.tone}`}>
                        {['rag', 'policy'].includes(card.id) ? <FileTextIcon size={15} /> : <DatabaseIcon size={15} />}
                      </span>
                      <span className="starter-tag">{card.tag}</span>
                    </div>
                    <strong>{card.prompt}</strong>
                    <small>{card.hint}</small>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="messages-stack">
              {messages.map((message, index) => (
                <Message
                  key={`${message.role}-${index}`}
                  message={message}
                  chatId={activeChatId}
                  index={index}
                  onCopy={handleCopyMessage}
                  onRegenerate={handleRegenerate}
                  onToggleLike={handleToggleLike}
                  onToggleFlag={handleToggleFlag}
                  onDoneStreaming={handleDoneStreaming}
                />
              ))}

              {isLoading && (
                <article className="message-row ai">
                  <div className="message-body">
                    <div className="message-meta">
                      <strong>KORE AI</strong>
                      <span className="mode-badge">Working…</span>
                    </div>
                    <div className="reasoning-card compact">
                      <span className="typing-dots" aria-hidden="true">
                        <i /><i /><i />
                      </span>
                      Reviewing your request and selecting a data source…
                    </div>
                  </div>
                </article>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </section>

        <footer className="agent-composer">
          <div className="composer-shell">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask a question or give KORE AI a task..."
              disabled={isLoading}
              rows={1}
            />
            <div className="composer-bottom">
              <div className="composer-tools">
                <button
                  type="button"
                  aria-label="Open quick actions"
                  aria-expanded={isToolPanelOpen}
                  onClick={() => setIsToolPanelOpen(prev => !prev)}
                >
                  <PlusIcon size={13} />
                </button>
                <button type="button" onClick={() => setIsToolPanelOpen(prev => !prev)}>
                  <SparkleIcon size={13} /> Suggested questions
                </button>
              </div>
              <button
                className="send-button"
                type="button"
                aria-label="Kirim pesan"
                onClick={() => handleSend()}
                disabled={!input.trim() || isLoading}
              >
                <ArrowUpIcon size={16} />
              </button>
            </div>

            {isToolPanelOpen && (
              <div className="quick-tool-panel">
                <p>Quick actions</p>
                {starterCards.map(({ prompt }) => (
                  <button key={prompt} type="button" onClick={() => handleToolPrompt(prompt)}>
                    {prompt}
                  </button>
                ))}
              </div>
            )}
          </div>
          <p>Personal data is limited to your account and responses show their active source.</p>
        </footer>
      </main>

      {toast && (
        <div className="toast" key={toast.id} role="status">
          {toast.text}
        </div>
      )}
    </div>
  )
}

function AuthScreen({ mode, form, error, submitting, onChange, onModeChange, onLogin, onRegister, allowSelfRegistration }) {
  const isRegister = mode === 'register'

  return (
    <div className="auth-page">
      <header className="auth-topbar">
        <div className="auth-brand">
          {createLogoMark()}
          <strong>KORE AI</strong>
          <span>Internal Workspace</span>
        </div>
        {allowSelfRegistration && (
          <div className="auth-actions">
            <button type="button" onClick={() => onModeChange(isRegister ? 'login' : 'register')}>
              {isRegister ? 'Sign in' : 'Create account'}
            </button>
          </div>
        )}
      </header>

      <main className="auth-main">
        <div className="auth-grid">
          <section className="auth-card" aria-label={isRegister ? 'Create a KORE AI account' : 'Sign in to KORE AI'}>
            <div className="auth-card-header">
              <h1>{isRegister ? 'Create your account' : 'Sign in to KORE AI'}</h1>
              <p>
                {isRegister
                  ? 'Register your employee ID to start using the company assistant.'
                  : 'Access operational data and company policy documents from one workspace.'}
              </p>
            </div>

            {allowSelfRegistration && (
              <div className="auth-card-tabs">
                <button
                  type="button"
                  className={`auth-card-tab ${!isRegister ? 'active' : ''}`}
                  onClick={() => onModeChange('login')}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  className={`auth-card-tab ${isRegister ? 'active' : ''}`}
                  onClick={() => onModeChange('register')}
                >
                  Create account
                </button>
              </div>
            )}

            <form onSubmit={isRegister ? onRegister : onLogin}>
              <label>
                <span>Employee ID</span>
                <input
                  value={form.employeeId}
                  onChange={(event) => onChange('employeeId', event.target.value)}
                  placeholder="e.g. EMP-001"
                  autoComplete="username"
                  disabled={submitting}
                />
              </label>

              {isRegister && (
                <label>
                  <span>Full name or preferred name</span>
                  <input
                    value={form.displayName}
                    onChange={(event) => onChange('displayName', event.target.value)}
                    placeholder="e.g. Alex Morgan"
                    autoComplete="name"
                    disabled={submitting}
                  />
                </label>
              )}

              <label>
                <span>Password</span>
                <input
                  value={form.password}
                  onChange={(event) => onChange('password', event.target.value)}
                  placeholder={isRegister ? 'At least 8 characters' : 'Enter your password'}
                  type="password"
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  disabled={submitting}
                />
              </label>

              {isRegister && (
                <label>
                  <span>Confirm password</span>
                  <input
                    value={form.confirmPassword}
                    onChange={(event) => onChange('confirmPassword', event.target.value)}
                    placeholder="Re-enter your password"
                    type="password"
                    autoComplete="new-password"
                    disabled={submitting}
                  />
                </label>
              )}

              {error && <p className="auth-error" role="alert">{error}</p>}

              <button className="auth-submit" type="submit" disabled={submitting}>
                <span>
                  {submitting
                    ? 'Working...'
                    : isRegister
                      ? 'Create account & sign in'
                      : 'Sign in to workspace'}
                </span>
                <ArrowRightIcon size={15} />
              </button>
            </form>

            {allowSelfRegistration ? (
              <div className="auth-switch">
                {isRegister ? 'Already have an account?' : 'New to KORE AI?'}
                <button type="button" onClick={() => onModeChange(isRegister ? 'login' : 'register')}>
                  {isRegister ? 'Sign in' : 'Create an account'}
                </button>
              </div>
            ) : (
              <p className="auth-switch">Need an account? Contact your HR or system administrator.</p>
            )}
          </section>

          <aside className="auth-overview" aria-label="How KORE AI works">
            <div className="overview-card">
              <div className="overview-head">
                <div>
                  <span className="overview-kicker">WORKSPACE SYSTEMS</span>
                  <strong>How KORE AI works</strong>
                </div>
                <span className="overview-count">03 ROUTES</span>
              </div>

              <div className="route-list">
                <div className="route-item">
                  <div className="route-item-row">
                    <span className="icon-tile blue"><DatabaseIcon size={15} /></span>
                    <div className="route-item-body">
                      <div className="route-item-top">
                        <b>Operational data</b>
                        <code>PostgreSQL</code>
                      </div>
                      <p>Check leave, overtime, attendance, and IT tickets linked to your account.</p>
                    </div>
                  </div>
                </div>

                <div className="route-item">
                  <div className="route-item-row">
                    <span className="icon-tile"><FileTextIcon size={15} /></span>
                    <div className="route-item-body">
                      <div className="route-item-top">
                        <b>Policy documents</b>
                        <code>RAG PDF</code>
                      </div>
                      <p>Search remote work policies, leave requirements, and internal procedures with citations.</p>
                    </div>
                  </div>
                </div>

                <div className="route-item">
                  <div className="route-item-row">
                    <span className="icon-tile"><MessageIcon size={15} /></span>
                    <div className="route-item-body">
                      <div className="route-item-top">
                        <b>General assistance</b>
                        <code>LLM</code>
                      </div>
                      <p>Get help with general workplace questions without inventing internal data.</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="overview-footer">
                <ShieldCheckIcon size={15} />
                <span>Personal data access is bound to your authenticated session.</span>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  )
}

function Message({ message, chatId, index, onCopy, onRegenerate, onToggleLike, onToggleFlag, onDoneStreaming }) {
  const isUser = message.role === 'user'
  const [displayLength, setDisplayLength] = useState(
    !isUser && message.streaming ? 0 : message.content.length
  )
  const [openCitation, setOpenCitation] = useState(null)

  useEffect(() => {
    if (isUser || !message.streaming) return undefined

    const total = message.content.length
    let current = 0
    let timerId

    const step = () => {
      current = Math.min(total, current + Math.max(1, Math.round(total / 45)))
      setDisplayLength(current)
      if (current < total) {
        timerId = setTimeout(step, 14)
      } else {
        onDoneStreaming?.(chatId, index)
      }
    }

    timerId = setTimeout(step, 14)
    return () => clearTimeout(timerId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (isUser) {
    return (
      <article className="message-row user">
        <div className="message-label">You</div>
        <div className="user-content">{message.content}</div>
        <time>{message.time}</time>
      </article>
    )
  }

  const shownContent = message.streaming ? message.content.slice(0, displayLength) : message.content
  const isStillStreaming = message.streaming && displayLength < message.content.length

  const inferredSource = inferSourceFromContent(message.content, message.source)
  const citations = Array.isArray(message.citations) ? message.citations : []
  const displayMeta = getResponseMeta(inferredSource, message.content)
  const isSystemNotice = message.source === 'System status'
  const mode = isSystemNotice ? message.mode : displayMeta.mode
  const status = isSystemNotice ? message.status : displayMeta.status
  const checks = isSystemNotice ? message.checks : displayMeta.checks

  return (
    <article className="message-row ai">
      <div className="message-body">
        <div className="message-meta">
          <strong>KORE AI</strong>
          {mode && <span className="mode-badge">{mode}</span>}
          <span>{message.time}</span>
        </div>

        {isSystemNotice && status && (
          <div className="reasoning-card">
            <div className="reasoning-head">
              <span>
                <i className="live-dot" />
                {status}
              </span>
            </div>
            {checks?.map((check, checkIndex) => (
              <p key={check}>
                <b>{checkIndex + 1}.</b> {check}
              </p>
            ))}
          </div>
        )}

        <div className="assistant-card">
          <div
            className="markdown-content"
            dangerouslySetInnerHTML={{
              __html: marked.parse(shownContent || '')
            }}
          />
          {isStillStreaming && <span className="stream-cursor" aria-hidden="true" />}
          {citations.length > 0 && !isStillStreaming && (
            <div className="source-row">
              <span className="source-heading">DOCUMENT SOURCES</span>
              {citations.map((citation, citationIndex) => {
                const label = `${citation.source || 'Document'}${citation.page ? ` · p. ${citation.page}` : ''}`
                const isOpen = openCitation === citationIndex
                return (
                  <div className="citation-item" key={`${label}-${citationIndex}`}>
                    <button
                      type="button"
                      className="citation-badge"
                      aria-expanded={isOpen}
                      onClick={() => setOpenCitation(isOpen ? null : citationIndex)}
                    >
                      <FileTextIcon size={12} />
                      <span>{label}</span>
                    </button>
                    {isOpen && (
                      <blockquote className="citation-excerpt">
                        {citation.excerpt || 'Source excerpt unavailable.'}
                      </blockquote>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="feedback-row">
          <button type="button" onClick={() => onCopy(message.content)}><CopyIcon size={12} /> Copy</button>
          <button type="button" onClick={() => onRegenerate(chatId, index)}><RefreshIcon size={12} /> Regenerate</button>
          <button
            type="button"
            className={message.liked ? 'active' : ''}
            onClick={() => onToggleLike(chatId, index)}
          >
            <ThumbUpIcon size={12} /> Like
          </button>
          <button
            type="button"
            className={message.flagged ? 'active flag' : ''}
            onClick={() => onToggleFlag(chatId, index)}
          >
            <FlagIcon size={12} /> Flag
          </button>
          <span>Agent response</span>
        </div>
      </div>
    </article>
  )
}

export default App
