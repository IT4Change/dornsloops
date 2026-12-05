/**
 * Minimal read-only client for the public pr0gramm API.
 *
 * Only SFW items (flags=1) are reachable without a session cookie, which is
 * all this project needs. Media lives on dedicated CDN hosts.
 */

import genericTagList from '../content/generic-tags.json' with { type: 'json' }

const API = 'https://pr0gramm.com/api'
const VID_CDN = 'https://vid.pr0gramm.com'
const THUMB_CDN = 'https://thumb.pr0gramm.com'

/**
 * Tags that describe the medium, the provenance or the post's rating rather than the
 * content — useless as a title, and the same list the wall's filter bar hides. It lives in
 * `content/` so both sides read it: this file is plain Node, the composable is a Nuxt app,
 * and JSON is the one format neither has to be taught.
 */
const GENERIC_TAGS = new Set(genericTagList)

/** Accepts a full pr0gramm URL or a bare item id. */
export function parseItemId(input) {
  const str = String(input).trim()
  if (/^\d+$/.test(str)) {
    return Number(str)
  }

  // The id is the last path segment, so matching it directly is enough — and query and
  // fragment come off first, so neither pattern nests one quantifier inside another the
  // way `pr0gramm\.com\/(?:[^/]+\/)*?(\d{4,})` did.
  const [path] = str.split(/[?#]/)
  const match = /\/(\d{4,})$/.exec(path)
  if (!str.includes('pr0gramm.com') || !match) {
    throw new Error(`Cannot extract a pr0gramm item id from "${input}"`)
  }
  return Number(match[1])
}

export function itemUrl(id) {
  return `https://pr0gramm.com/new/${id}`
}

async function apiGet(path, params) {
  const url = new URL(`${API}/${path}`)
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value)
  }

  const res = await fetch(url, { headers: { 'User-Agent': 'dornhoeschen-ingest/1.0' } })
  if (!res.ok) {
    throw new Error(`${path} responded ${res.status}`)
  }

  const body = await res.json()
  if (body.error) {
    throw new Error(`${path}: ${body.error} (${body.msg ?? ''})`)
  }
  return body
}

/**
 * `items/get` returns a window of items around the given id rather than the
 * item itself, so the match has to be picked out explicitly.
 */
export async function fetchItem(id) {
  const body = await apiGet('items/get', { id, flags: 1 })
  const item = body.items?.find((candidate) => candidate.id === id)
  if (!item) {
    throw new Error(
      `Item ${id} is not in the SFW feed — it is either NSFW/NSFP (needs a login) or deleted`,
    )
  }
  return item
}

/**
 * The API only hands out tags that are publicly visible on the post, so they
 * are all kept — just ordered by confidence, which puts the most agreed-upon
 * tag first.
 */
export async function fetchTags(id) {
  const body = await apiGet('items/info', { itemId: id })
  return (body.tags ?? []).sort((a, b) => b.confidence - a.confidence).map((tag) => tag.tag)
}

/**
 * Uploaders often tag a loop with the track it uses, and that tag tends to win
 * on confidence — a far better title than the bare item id.
 */
export function guessTitle(tags, id) {
  const named = tags.find((tag) => !GENERIC_TAGS.has(tag.toLowerCase()) && tag.length > 3)
  return named ?? `Loop ${id}`
}

/** Variant paths are inconsistently prefixed with a slash across items. */
function mediaUrl(host, path) {
  return `${host}/${String(path).replace(/^\/+/, '')}`
}

export function videoUrl(path) {
  return mediaUrl(VID_CDN, path)
}

export function thumbUrl(path) {
  return mediaUrl(THUMB_CDN, path)
}

/**
 * Picks the variant that needs the least post-processing, preferring, in order:
 * fits the size budget, h264 (universally playable), fits the height budget,
 * then the highest remaining resolution.
 */
export function pickVariant(item, { maxHeight, maxBytes }) {
  const candidates = (item.variants ?? []).map((variant) => ({
    name: variant.name,
    path: variant.path,
    codec: variant.codec ?? 'unknown',
    width: variant.width ?? item.width,
    height: variant.height ?? item.height,
    bytes: variant.fileSize ?? 0,
  }))

  // Older items carry no variant list at all; `image` is always a playable mp4.
  if (!candidates.length) {
    candidates.push({
      name: 'original',
      path: item.image,
      codec: 'h264',
      width: item.width,
      height: item.height,
      bytes: 0,
    })
  }

  const rank = (candidate) => [
    candidate.bytes > maxBytes ? 1 : 0,
    candidate.codec === 'h264' ? 0 : 1,
    candidate.height > maxHeight ? 1 : 0,
    -candidate.height,
  ]

  return candidates.sort((a, b) => {
    const [left, right] = [rank(a), rank(b)]
    for (let i = 0; i < left.length; i++) {
      if (left[i] !== right[i]) {
        return left[i] - right[i]
      }
    }
    return 0
  })[0]
}
