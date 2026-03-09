import express from 'express'
import Parser from 'rss-parser'
import path from 'path'
import { fileURLToPath } from 'url'

const app = express()
const port = Number(process.env.PORT || 8787)
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const distDir = path.resolve(__dirname, '../dist')

const parser = new Parser({ timeout: 15000 })

const DAILY_RELEASE_MINUTES = 6 * 60 + 40

const TOPIC_KEYWORDS = [
  'health',
  'food',
  'nutrition',
  'diet',
  'sleep',
  'stress',
  'anger',
  'mental',
  'wellness',
  'exercise',
  'brain',
  'habit',
  'lifestyle',
]

const FEEDS = [
  {
    id: 'bbc-health',
    source: 'BBC',
    category: 'Health Trend',
    url: 'https://feeds.bbci.co.uk/news/health/rss.xml',
  },
  {
    id: 'science-daily-health',
    source: 'ScienceDaily',
    category: 'Health Science',
    url: 'https://www.sciencedaily.com/rss/health_medicine.xml',
  },
  {
    id: 'nhk-world',
    source: 'NHK World',
    category: 'Japan Trend',
    url: 'https://www3.nhk.or.jp/nhkworld/en/news/rss/',
  },
]

const COVER_POOL = [
  'https://images.unsplash.com/photo-1498837167922-ddd27525d352?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1490645935967-10de6ba17061?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1504754524776-8f4f37790ca0?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1476224203421-9ac39bcb3327?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1495521821757-a1efb6729352?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1505576633757-0ac1084af824?auto=format&fit=crop&w=1200&q=80',
]

const fallbackArticles = [
  {
    id: 'fallback-anger-tips',
    title: 'Five Food and Habit Tips to Remember Before You Get Angry',
    subtitle: 'Practical steps that can lower emotional spikes and protect long-term health.',
    category: 'Mind-Body Habit',
    level: 'Advanced',
    wordCount: 320,
    source: 'Daily Learning Fallback',
    publishedAt: new Date().toISOString(),
    cover:
      'https://images.unsplash.com/photo-1498837167922-ddd27525d352?auto=format&fit=crop&w=1200&q=80',
    body:
      'Before anger escalates, drink a full glass of water and pause for sixty seconds, because dehydration can intensify irritability and reduce cognitive control. Choose slower-digesting foods such as whole grains, nuts, and yogurt, since abrupt blood sugar swings often amplify emotional reactivity. Keep a short breathing protocol ready, for example inhaling for four counts and exhaling for six counts, to shift your nervous system away from an immediate threat response. Reframe the trigger in one sentence by asking what evidence you have and what assumption you are making, because language precision lowers impulsive interpretation. Finally, delay any critical message for at least ten minutes and take a short walk, allowing your prefrontal decision system to recover before you respond.',
    link: '',
  },
  {
    id: 'fallback-food-focus',
    title: 'How Daily Food Choices Influence Focus, Mood, and Sustainable Learning',
    subtitle: 'Nutrition strategies that support concentration without extreme dieting.',
    category: 'Food & Learning',
    level: 'Advanced',
    wordCount: 300,
    source: 'Daily Learning Fallback',
    publishedAt: new Date().toISOString(),
    cover:
      'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=1200&q=80',
    body:
      'A stable learning routine depends on energy consistency rather than occasional bursts of motivation, and food timing is one of the strongest hidden variables. A breakfast that combines protein, fiber, and healthy fats tends to sustain attention longer than high-sugar alternatives that produce rapid crashes. Midday meals should be moderate and balanced, because large portions can increase post-lunch fatigue and reduce memory encoding quality. Fermented foods and diverse vegetables may support gut health, which is increasingly associated with emotional regulation through gut-brain signaling pathways. If you track focus quality for two weeks alongside meal patterns, you can identify practical adjustments that improve both vocabulary retention and mood stability.',
    link: '',
  },
]

let cache = {
  releaseDateKey: '',
  articles: [],
  updatedAt: '',
}

function getJstNowParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)

  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return {
    dateKey: `${map.year}-${map.month}-${map.day}`,
    minuteOfDay: Number(map.hour) * 60 + Number(map.minute),
  }
}

function getPreviousJstDateKey(dateKey) {
  const base = new Date(`${dateKey}T00:00:00+09:00`)
  base.setDate(base.getDate() - 1)
  const y = base.getUTCFullYear()
  const m = String(base.getUTCMonth() + 1).padStart(2, '0')
  const d = String(base.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function getEffectiveReleaseDateKey() {
  const { dateKey, minuteOfDay } = getJstNowParts()
  return minuteOfDay >= DAILY_RELEASE_MINUTES ? dateKey : getPreviousJstDateKey(dateKey)
}

function stripHtml(text = '') {
  return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
}

function roughWordCount(text = '') {
  return (text.match(/[A-Za-z][A-Za-z'-]*/g) || []).length
}

function containsFocusKeyword(text = '') {
  const normalized = text.toLowerCase()
  return TOPIC_KEYWORDS.some((keyword) => normalized.includes(keyword))
}

function hashString(text = '') {
  let hash = 0
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0
  }
  return hash
}

function getFallbackCover(seedText) {
  const index = hashString(seedText) % COVER_POOL.length
  return COVER_POOL[index]
}

function getCover(item, seedText) {
  if (item.enclosure?.url) return item.enclosure.url

  const rawHtml = item['content:encoded'] || item.content || ''
  const match = rawHtml.match(/<img[^>]+src=["']([^"']+)["']/i)
  if (match?.[1]) return match[1]

  return getFallbackCover(seedText)
}

function toLongBody(title, summary, category) {
  const base = `${title}. ${summary}`.trim()

  if (category === 'Japan Trend') {
    return `${base} In Japan, readers are paying close attention to how daily routines, food choices, and stress-management habits influence long-term wellbeing. A useful learning method is to identify one practical action from the article, apply it for one week, and then evaluate your mood, sleep quality, and concentration with short notes.`
  }

  return `${base} To make this insight actionable, connect the article to one concrete behavior you can repeat every day, such as adjusting meal composition, taking a short walk before difficult conversations, or creating a fixed cooldown routine when frustration rises. Sustainable progress comes from small repeated actions rather than occasional intense effort.`
}

function toArticle(item, feed) {
  const title = stripHtml(item.title || 'Untitled article')
  const summary = stripHtml(item.contentSnippet || item.summary || item.content || '')
  const id = `${feed.id}-${item.guid || item.link || title}`
  const body = toLongBody(title, summary || 'This report highlights current developments in health and lifestyle.', feed.category)
  const category = feed.category

  return {
    id,
    title,
    subtitle: summary.slice(0, 140) || `${category} update`,
    category,
    level: 'Advanced',
    wordCount: Math.max(roughWordCount(body), 120),
    source: feed.source,
    publishedAt: item.isoDate || item.pubDate || new Date().toISOString(),
    cover: getCover(item, id),
    body,
    link: item.link || '',
  }
}

function assignDistinctCovers(articles) {
  const used = new Set()
  let pointer = 0

  return articles.map((article) => {
    let cover = article.cover
    if (!cover || used.has(cover)) {
      while (used.has(COVER_POOL[pointer % COVER_POOL.length])) {
        pointer += 1
      }
      cover = COVER_POOL[pointer % COVER_POOL.length]
      pointer += 1
    }
    used.add(cover)
    return { ...article, cover }
  })
}

async function fetchLiveArticles() {
  const batches = await Promise.all(
    FEEDS.map(async (feed) => {
      try {
        const parsed = await parser.parseURL(feed.url)
        const items = (parsed.items || []).slice(0, 20)

        const filtered = items.filter((item) => {
          if (feed.category === 'Japan Trend') {
            return true
          }
          const text = `${item.title || ''} ${item.contentSnippet || ''} ${item.summary || ''}`
          return containsFocusKeyword(text)
        })

        return filtered.map((item) => toArticle(item, feed))
      } catch {
        return []
      }
    }),
  )

  const all = batches.flat().sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))

  if (all.length === 0) {
    return fallbackArticles
  }

  const selected = []
  const categories = ['Health Trend', 'Health Science', 'Japan Trend']

  categories.forEach((category) => {
    const matches = all.filter((article) => article.category === category)
    selected.push(...matches.slice(0, 2))
  })

  for (const article of all) {
    if (selected.length >= 8) break
    if (!selected.find((item) => item.id === article.id)) {
      selected.push(article)
    }
  }

  if (selected.length < 4) {
    return assignDistinctCovers([...selected, ...fallbackArticles].slice(0, 6))
  }

  return assignDistinctCovers(selected.slice(0, 8))
}

async function refreshCacheIfNeeded(force = false) {
  const effectiveKey = getEffectiveReleaseDateKey()
  if (!force && cache.releaseDateKey === effectiveKey && cache.articles.length > 0) {
    return cache
  }

  const articles = await fetchLiveArticles()
  cache = {
    releaseDateKey: effectiveKey,
    articles,
    updatedAt: new Date().toISOString(),
  }
  return cache
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true })
})

app.get('/api/articles/daily', async (_req, res) => {
  const data = await refreshCacheIfNeeded(false)
  res.json(data)
})

app.post('/api/articles/refresh', async (_req, res) => {
  const data = await refreshCacheIfNeeded(true)
  res.json(data)
})

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(distDir))
  app.get(/.*/, (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'))
  })
}

app.listen(port, '0.0.0.0', () => {
  // eslint-disable-next-line no-console
  console.log(`News API running on http://localhost:${port}`)
})
