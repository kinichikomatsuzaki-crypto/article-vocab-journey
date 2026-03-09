import { useEffect, useMemo, useState } from 'react'
import './App.css'

const WORDS_KEY = 'eng-ja-trainer-words-v6'
const REVIEW_DAYS = [1, 3, 7, 14, 30]

const STOP_WORDS = new Set([
  'the',
  'and',
  'that',
  'with',
  'this',
  'from',
  'they',
  'them',
  'into',
  'their',
  'have',
  'has',
  'been',
  'were',
  'will',
  'can',
  'your',
  'you',
  'for',
  'are',
  'not',
  'but',
  'more',
  'than',
  'when',
  'what',
  'where',
  'which',
  'while',
  'then',
  'about',
  'after',
  'before',
  'under',
  'over',
  'between',
])

function safeId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function normalizeWord(raw) {
  return raw.toLowerCase().replace(/[^a-z'-]/g, '')
}

function splitSentences(text) {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function buildHighlightSet(text) {
  const counts = new Map()
  const words = text.match(/[A-Za-z][A-Za-z'-]{4,}/g) || []

  words.forEach((word) => {
    const n = normalizeWord(word)
    if (!n || STOP_WORDS.has(n)) return
    counts.set(n, (counts.get(n) || 0) + 1)
  })

  return new Set(
    [...counts.entries()]
      .sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1]
        if (b[0].length !== a[0].length) return b[0].length - a[0].length
        return a[0].localeCompare(b[0])
      })
      .slice(0, 22)
      .map(([word]) => word),
  )
}

function renderSentenceWithHighlights(sentence, highlightSet, onWordTap) {
  const tokens = sentence.split(/(\s+)/)

  return tokens.map((token, idx) => {
    const normalized = normalizeWord(token)
    const clickable = normalized.length >= 4 && highlightSet.has(normalized)

    if (!clickable) {
      return <span key={`${token}-${idx}`}>{token}</span>
    }

    return (
      <button
        key={`${token}-${idx}`}
        className="inline-word"
        onClick={() => onWordTap(normalized)}
        type="button"
      >
        {token}
      </button>
    )
  })
}

function addDays(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString()
}

function formatDate(dateString) {
  return new Date(dateString).toLocaleDateString('ja-JP')
}

function formatJstDate(dateString) {
  return new Date(dateString).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })
}

function pickRandomId(words, excludeId = '') {
  if (words.length === 0) return null
  const pool = words.filter((item) => item.id !== excludeId)
  const source = pool.length > 0 ? pool : words
  return source[Math.floor(Math.random() * source.length)]?.id || null
}

async function fetchDictionary(word) {
  const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${word}`)
  if (!response.ok) throw new Error('Dictionary lookup failed.')
  const data = await response.json()
  const first = data?.[0]
  const firstMeaning = first?.meanings?.[0]
  const firstDefinition = firstMeaning?.definitions?.[0]

  return {
    word: first?.word || word,
    phonetic: first?.phonetic || first?.phonetics?.find((p) => p.text)?.text || '',
    partOfSpeech: firstMeaning?.partOfSpeech || '',
    englishMeaning: firstDefinition?.definition || 'No definition found.',
    example:
      firstDefinition?.example || `The term ${word} appears in current health reporting.`,
  }
}

async function translateToJapanese(text) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|ja`
  const response = await fetch(url)
  if (!response.ok) throw new Error('Japanese translation failed.')
  const data = await response.json()
  const translated = data?.responseData?.translatedText
  if (!translated) throw new Error('Japanese translation unavailable.')
  return translated
}

function playVoice(text) {
  if (!window.speechSynthesis || !text) return
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'en-US'
  utterance.rate = 0.95
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(utterance)
}

function App() {
  const [tab, setTab] = useState('feed')
  const [words, setWords] = useState([])
  const [articles, setArticles] = useState([])
  const [articlesState, setArticlesState] = useState('loading')
  const [releaseDateKey, setReleaseDateKey] = useState('')
  const [updatedAt, setUpdatedAt] = useState('')
  const [selectedArticleId, setSelectedArticleId] = useState('')

  const [lookup, setLookup] = useState(null)
  const [lookupState, setLookupState] = useState('idle')
  const [message, setMessage] = useState('')

  const [reviewMode, setReviewMode] = useState('random')
  const [randomCurrentId, setRandomCurrentId] = useState(null)
  const [reviewStage, setReviewStage] = useState('ask')
  const [reviewAutoPlayed, setReviewAutoPlayed] = useState(false)

  useEffect(() => {
    try {
      const storedWords = localStorage.getItem(WORDS_KEY)
      if (storedWords) setWords(JSON.parse(storedWords))
    } catch {
      setWords([])
    }
  }, [])

  useEffect(() => {
    localStorage.setItem(WORDS_KEY, JSON.stringify(words))
  }, [words])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 2600)
    return () => clearTimeout(timer)
  }, [message])

  async function loadDailyArticles() {
    setArticlesState('loading')
    try {
      const response = await fetch('/api/articles/daily')
      if (!response.ok) throw new Error('Failed to load articles')
      const data = await response.json()
      setArticles(Array.isArray(data.articles) ? data.articles : [])
      setReleaseDateKey(data.releaseDateKey || '')
      setUpdatedAt(data.updatedAt || '')
      setArticlesState('ready')
    } catch {
      setArticlesState('error')
      setArticles([])
    }
  }

  useEffect(() => {
    loadDailyArticles()
    const timer = setInterval(() => {
      loadDailyArticles()
    }, 5 * 60 * 1000)

    return () => clearInterval(timer)
  }, [])

  const selectedArticle = articles.find((a) => a.id === selectedArticleId) || null
  const highlightSet = useMemo(
    () => buildHighlightSet(selectedArticle?.body || ''),
    [selectedArticle?.body],
  )

  const dueWords = useMemo(() => {
    const now = Date.now()
    return words
      .filter((w) => new Date(w.dueAt).getTime() <= now)
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
  }, [words])

  const reviewWord = useMemo(() => {
    if (reviewMode === 'due') {
      return dueWords[0] || null
    }
    return words.find((w) => w.id === randomCurrentId) || null
  }, [dueWords, randomCurrentId, reviewMode, words])

  useEffect(() => {
    if (reviewMode === 'random' && words.length > 0) {
      const exists = words.some((item) => item.id === randomCurrentId)
      if (!randomCurrentId || !exists) {
        setRandomCurrentId(pickRandomId(words))
      }
    }
    if (words.length === 0) {
      setRandomCurrentId(null)
    }
  }, [randomCurrentId, reviewMode, words])

  useEffect(() => {
    setReviewStage('ask')
    setReviewAutoPlayed(false)
  }, [reviewWord?.id, reviewMode])

  async function openWordLookup(rawWord) {
    const word = normalizeWord(rawWord)
    if (!word || word.length < 3) return

    setLookupState('loading')
    setLookup({ word })

    try {
      const dict = await fetchDictionary(word)
      let japanese = '日本語訳を取得できませんでした。'
      try {
        japanese = await translateToJapanese(dict.englishMeaning)
      } catch {
        // fallback
      }

      setLookupState('ready')
      setLookup({ ...dict, japaneseMeaning: japanese })
    } catch {
      setLookupState('ready')
      setLookup({
        word,
        phonetic: '',
        partOfSpeech: '',
        englishMeaning: 'Definition not available from online dictionary.',
        japaneseMeaning: '辞書APIから取得できませんでした。',
        example: `This article uses the word ${word} in context.`,
      })
    }
  }

  function registerWordFromLookup() {
    if (!lookup?.word) {
      setMessage('No word selected.')
      return
    }

    const normalized = lookup.word.toLowerCase()
    const exists = words.some((w) => w.word.toLowerCase() === normalized)
    if (exists) {
      setMessage('This word is already in your notebook.')
      return
    }

    const item = {
      id: safeId(),
      word: normalized,
      phonetic: lookup.phonetic || '',
      englishMeaning: lookup.englishMeaning || '',
      japaneseMeaning: lookup.japaneseMeaning || '',
      example: lookup.example || '',
      sourceTitle: selectedArticle?.title || 'Daily article',
      intervalIndex: 0,
      dueAt: addDays(REVIEW_DAYS[0]),
      reviewCount: 0,
      createdAt: new Date().toISOString(),
    }

    setWords((prev) => [item, ...prev])
    setLookup(null)
    setLookupState('idle')
    setMessage(`Added "${normalized}" to notebook.`)

    if (reviewMode === 'random') {
      setRandomCurrentId((current) => current || item.id)
    }
  }

  function advanceRandom(currentId) {
    if (reviewMode !== 'random') return
    setRandomCurrentId(pickRandomId(words, currentId))
  }

  function markRemembered() {
    if (!reviewWord) return

    setWords((prev) =>
      prev.map((item) => {
        if (item.id !== reviewWord.id) return item
        const nextIndex = Math.min(item.intervalIndex + 1, REVIEW_DAYS.length - 1)
        return {
          ...item,
          intervalIndex: nextIndex,
          dueAt: addDays(REVIEW_DAYS[nextIndex]),
          reviewCount: item.reviewCount + 1,
        }
      }),
    )

    advanceRandom(reviewWord.id)
  }

  function markNotYetAndShowHint() {
    if (!reviewWord) return
    setReviewStage('hint')

    if (!reviewAutoPlayed && reviewWord.example) {
      playVoice(reviewWord.example)
      setReviewAutoPlayed(true)
    }
  }

  function proceedAfterHint() {
    if (!reviewWord) return

    setWords((prev) =>
      prev.map((item) => {
        if (item.id !== reviewWord.id) return item
        return {
          ...item,
          intervalIndex: 0,
          dueAt: addDays(1),
          reviewCount: item.reviewCount + 1,
        }
      }),
    )

    setReviewStage('ask')
    advanceRandom(reviewWord.id)
  }

  function deleteWord(id) {
    setWords((prev) => prev.filter((item) => item.id !== id))
  }

  return (
    <main className="screen">
      <header className="app-header">
        <p className="brand">English x Japanese</p>
        <h1>Article Vocabulary Journey</h1>
      </header>

      {message && <p className="toast">{message}</p>}

      {tab === 'feed' && !selectedArticle && (
        <section className="feed">
          <article className="panel info-panel">
            <p className="tip">Focus topics: food, health, stress control, and practical daily habits.</p>
            {releaseDateKey && <p className="meta-bottom">Daily release (JST): {releaseDateKey} 06:40</p>}
            {updatedAt && <p className="meta-bottom">Last fetched: {formatJstDate(updatedAt)} JST</p>}
            <button className="ghost" onClick={loadDailyArticles}>
              Refresh now
            </button>
          </article>

          {articlesState === 'loading' && <p className="empty">Loading health-focused articles...</p>}
          {articlesState === 'error' && (
            <p className="empty">Could not load live articles now. Try refresh in a moment.</p>
          )}

          {articles.map((article) => (
            <button
              key={article.id}
              className="card"
              onClick={() => {
                setSelectedArticleId(article.id)
                setLookup(null)
              }}
            >
              <img src={article.cover} alt={article.title} />
              <div>
                <p className="meta-top">
                  {article.category} · {article.level}
                </p>
                <h3>{article.title}</h3>
                <p className="subtitle">{article.subtitle}</p>
                <p className="meta-bottom">
                  {article.wordCount} words · {article.source}
                </p>
              </div>
            </button>
          ))}
        </section>
      )}

      {tab === 'feed' && selectedArticle && (
        <section className="article-view">
          <button className="back" onClick={() => setSelectedArticleId('')}>
            ← Back to feed
          </button>

          <article className="panel reading-panel">
            <h2>{selectedArticle.title}</h2>
            <p className="subtitle">{selectedArticle.subtitle}</p>
            <img className="hero" src={selectedArticle.cover} alt={selectedArticle.title} />

            <p className="tip">Tap green dotted words to open dictionary and register.</p>

            <div className="reading-text">
              {splitSentences(selectedArticle.body).map((sentence, index) => (
                <p key={`${index}-${sentence.slice(0, 18)}`}>
                  {renderSentenceWithHighlights(sentence, highlightSet, openWordLookup)}
                </p>
              ))}
            </div>

            {selectedArticle.link && (
              <p className="meta-bottom">
                Source: <a href={selectedArticle.link} target="_blank" rel="noreferrer">Open original article</a>
              </p>
            )}
          </article>
        </section>
      )}

      {tab === 'review' && (
        <section className="panel review">
          <h2>Exam Mode</h2>

          <div className="mode-row">
            <button
              className={reviewMode === 'random' ? 'active-pill' : 'ghost'}
              onClick={() => setReviewMode('random')}
            >
              Random
            </button>
            <button
              className={reviewMode === 'due' ? 'active-pill' : 'ghost'}
              onClick={() => setReviewMode('due')}
            >
              Due only ({dueWords.length})
            </button>
          </div>

          {!reviewWord && (
            <p className="empty">
              {reviewMode === 'due'
                ? 'No due words now. Switch to Random for continuous practice.'
                : 'No words in notebook yet.'}
            </p>
          )}

          {reviewWord && (
            <article className="review-card">
              <p className="tip">Do you remember this word?</p>
              <p className="question">{reviewWord.word}</p>

              {reviewStage === 'ask' && (
                <div className="actions two">
                  <button className="primary" onClick={markRemembered}>
                    Yes, remember
                  </button>
                  <button className="secondary" onClick={markNotYetAndShowHint}>
                    Not yet
                  </button>
                </div>
              )}

              {reviewStage === 'hint' && (
                <div className="hint-box">
                  <p>
                    <strong>Hint (日本語):</strong> {reviewWord.japaneseMeaning || 'ヒントなし'}
                  </p>
                  {reviewWord.example && (
                    <>
                      <p>
                        <strong>Example:</strong> {reviewWord.example}
                      </p>
                      <button className="ghost" onClick={() => playVoice(reviewWord.example)}>
                        Play example sentence
                      </button>
                    </>
                  )}
                  <div className="actions">
                    <button className="primary" onClick={proceedAfterHint}>
                      Next word
                    </button>
                  </div>
                </div>
              )}
            </article>
          )}
        </section>
      )}

      {tab === 'words' && (
        <section className="panel notebook">
          <h2>Notebook</h2>
          {words.length === 0 && <p className="empty">No saved words yet.</p>}
          <ul>
            {words.map((item) => (
              <li key={item.id}>
                <div>
                  <h3>{item.word}</h3>
                  <p>{item.japaneseMeaning || item.englishMeaning}</p>
                  <p className="meta-bottom">Next review: {formatDate(item.dueAt)}</p>
                </div>
                <button className="danger" onClick={() => deleteWord(item.id)}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <nav className="bottom-nav">
        <button className={tab === 'feed' ? 'active' : ''} onClick={() => setTab('feed')}>
          Feed
        </button>
        <button className={tab === 'review' ? 'active' : ''} onClick={() => setTab('review')}>
          Review
        </button>
        <button className={tab === 'words' ? 'active' : ''} onClick={() => setTab('words')}>
          Notebook
        </button>
      </nav>

      {lookup && (
        <section className="lookup-sheet" role="dialog" aria-label="Dictionary info">
          <div className="sheet-head">
            <h3>{lookup.word}</h3>
            <button onClick={() => setLookup(null)}>Close</button>
          </div>

          {lookupState === 'loading' && <p>Loading dictionary...</p>}

          {lookupState !== 'loading' && (
            <>
              {lookup.phonetic && <p className="phonetic">{lookup.phonetic}</p>}
              {lookup.partOfSpeech && <p className="meta-top">{lookup.partOfSpeech}</p>}
              <p>
                <strong>EN:</strong> {lookup.englishMeaning}
              </p>
              <p>
                <strong>日本語:</strong> {lookup.japaneseMeaning}
              </p>
              <p>
                <strong>Example:</strong> {lookup.example}
              </p>
              <div className="actions">
                <button className="ghost" onClick={() => playVoice(lookup.example)}>
                  Play example
                </button>
                <button className="primary" onClick={registerWordFromLookup}>
                  Add to Notebook
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </main>
  )
}

export default App
