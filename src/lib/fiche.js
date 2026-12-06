// Link with the candidate file on the Yeita recruitment site (recrutement.yeita.fr).
// - The EC1 sheet opens the game with ?fiche=<sheet URL>&candidat=<name>&maitre=<host>: names are prefilled and, at the
//   end, « Enregistrer dans la fiche » sends the game to the sheet. Only an address of the recruitment site (or a local
//   test server) is accepted, so the candidate's choices never go anywhere else.
// - The sheet shows a saved result with #voir=<game>: the profile page opens read-only, nothing is sent anywhere.
// The game travels in the URL fragment (#…), which browsers never send to a server.

export const FICHE_HOSTS = ['recrutement.yeita.fr']
const LOCAL_HOSTS = ['localhost', '127.0.0.1']

// The sheet URL if it may receive the game, else null.
export function ficheUrl(raw) {
  if (!raw) return null
  try {
    const url = new URL(raw)
    const ok =
      (url.protocol === 'https:' && FICHE_HOSTS.includes(url.hostname)) ||
      (['http:', 'https:'].includes(url.protocol) && LOCAL_HOSTS.includes(url.hostname))
    if (!ok) return null
    url.hash = ''
    return url
  } catch {
    return null
  }
}

// UTF-8 JSON <-> base64url, for the URL fragment.
export function encodeGame(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj))
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function decodeGame(text) {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))))
}

// Reads the page address: { fiche: URL|null, candidat, maitre, voir: object|null }.
export function readLink(location) {
  const params = new URLSearchParams(location.search)
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''))
  let voir = null
  if (hash.get('voir')) {
    try {
      voir = decodeGame(hash.get('voir'))
    } catch {
      voir = null
    }
  }
  return {
    fiche: ficheUrl(params.get('fiche')),
    candidat: (params.get('candidat') || '').trim().slice(0, 120),
    maitre: (params.get('maitre') || '').trim().slice(0, 120),
    voir,
  }
}

// « camille rousseau » → « Camille ROUSSEAU » : first name, then family name in capitals (as on the recruitment site).
export function prenomNom(full) {
  const words = String(full || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (!words.length) return ''
  const cap = (w) =>
    w.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (m, sep, letter) => sep + letter.toUpperCase())
  // A word already in capitals is the family name, wherever it is (« ROUSSEAU Camille »).
  const upper = words.filter((w) => w.length > 1 && w === w.toUpperCase() && /\p{L}/u.test(w))
  if (upper.length && upper.length < words.length)
    return [
      ...words.filter((w) => !upper.includes(w)).map(cap),
      ...upper.map((w) => w.toUpperCase()),
    ].join(' ')
  if (words.length === 1) return cap(words[0])
  return [cap(words[0]), ...words.slice(1).map((w) => w.toUpperCase())].join(' ')
}
