import { useMemo, useState } from 'react'
import SiteFooter from './components/SiteFooter.jsx'
import SiteHeader from './components/SiteHeader.jsx'
import { NOTE_MAX_LENGTH } from './components/NotesPanel.jsx'
import { downloadJson, exportFileName, printWithTitle } from './lib/exports.js'
import { encodeGame, readLink } from './lib/fiche.js'
import { profiles, situations, tiebreakSituations, values } from './lib/gameData.js'
import {
  cardValueIndex,
  cardsPerValue,
  countValues,
  createTiebreakRound,
  findProfile,
  resolveRanking,
} from './lib/scoring.js'
import { parseSession, serializeSession } from './lib/session.js'
import PlayScreen from './screens/PlayScreen.jsx'
import ProfileScreen from './screens/ProfileScreen.jsx'
import WelcomeScreen from './screens/WelcomeScreen.jsx'

// Opened from a candidate's EC1 sheet: the sheet address and the names come with the link (see lib/fiche.js).
const LINK = readLink(window.location)
const EMPTY_PERSON = {
  candidateName: LINK.candidat,
  hostName: LINK.maitre,
  date: new Date().toLocaleDateString('en-CA'),
}
const VALUE_IDS = values.map((v) => v.id)
const VALUE_OF_CARD = cardValueIndex([...situations, ...tiebreakSituations], values)
const valueById = (id) => values.find((v) => v.id === id)

// Profile reached by a set of answers and tie-breaks: { dominant, second } or { pending }.
function rankingOf(deck, answers, tiebreaks) {
  return resolveRanking(
    countValues(deck, answers, VALUE_OF_CARD, VALUE_IDS),
    tiebreaks,
    VALUE_OF_CARD,
  )
}

// A game saved in a candidate's file, opened with #voir=… to look at the result again: null if absent or invalid.
function gameToView() {
  if (!LINK.voir) return null
  try {
    const session = parseSession(
      LINK.voir,
      situations,
      tiebreakSituations,
      VALUE_IDS,
      NOTE_MAX_LENGTH,
    )
    return rankingOf(session.deck, session.answers, session.tiebreaks).pending ? null : session
  } catch {
    return null
  }
}
const VIEWED = gameToView()

// Stages: "welcome" → "play" (rounds) → "tiebreak" (only on a tie, 1 or 2 rounds) → "results".
// "review" is reached by importing a saved game, to write notes after the interview.
// "view" shows a game saved in a candidate's file (#voir=…), read-only.
export default function App() {
  const [stage, setStage] = useState(VIEWED ? 'view' : 'welcome')
  const [setupOpen, setSetupOpen] = useState(false)
  const [person, setPerson] = useState(
    VIEWED
      ? {
          candidateName: VIEWED.candidateName,
          hostName: VIEWED.hostName,
          date: VIEWED.date,
        }
      : EMPTY_PERSON,
  )
  const [deck, setDeck] = useState(VIEWED ? VIEWED.deck : [])
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState(VIEWED ? VIEWED.answers : {})
  const [tiebreaks, setTiebreaks] = useState(VIEWED ? VIEWED.tiebreaks : [])
  const [tiebreakRound, setTiebreakRound] = useState(null)
  const [tiebreakPick, setTiebreakPick] = useState([])
  const [notes, setNotes] = useState(VIEWED ? VIEWED.notes : {})
  const [ficheStatus, setFicheStatus] = useState('')
  const [printWithNotes, setPrintWithNotes] = useState(true)
  const [importError, setImportError] = useState('')

  const showsProfile = stage === 'results' || stage === 'review' || stage === 'view'
  const round = deck[index]
  const selected = round ? answers[round.id] || [] : []
  const ranking = useMemo(
    () => (showsProfile ? rankingOf(deck, answers, tiebreaks) : null),
    [showsProfile, deck, answers, tiebreaks],
  )

  const updatePerson = (changes) => setPerson((p) => ({ ...p, ...changes }))

  function start() {
    if (!person.candidateName.trim() || !person.hostName.trim() || !person.date) return
    setDeck(situations)
    setAnswers({})
    setTiebreaks([])
    setNotes({})
    setIndex(0)
    setStage('play')
    setSetupOpen(false)
  }

  function reset() {
    setStage('welcome')
    setDeck([])
    setAnswers({})
    setTiebreaks([])
    setTiebreakRound(null)
    setIndex(0)
    setSetupOpen(false)
  }

  // Toggles a card; when `required` cards are selected, the others are disabled (see PlayScreen).
  const toggle = (list, cardId, required) =>
    list.includes(cardId)
      ? list.filter((id) => id !== cardId)
      : list.length < required
        ? [...list, cardId]
        : list

  function pick(cardId) {
    setAnswers((previous) => ({ ...previous, [round.id]: toggle(selected, cardId, 2) }))
  }

  // After the last round, and after each tie-break: show the profile, or play a tie-break round
  // with only the cards of the tied values.
  function continueWith(nextTiebreaks) {
    const next = rankingOf(deck, answers, nextTiebreaks)
    setTiebreaks(nextTiebreaks)
    setTiebreakPick([])
    if (next.pending) {
      setTiebreakRound({
        between: next.pending,
        situation: createTiebreakRound(
          tiebreakSituations,
          nextTiebreaks.length,
          next.pending,
          VALUE_OF_CARD,
        ),
      })
      setStage('tiebreak')
    } else {
      setTiebreakRound(null)
      setStage('results')
    }
  }

  function nextRound() {
    if (selected.length !== 2) return
    if (index < deck.length - 1) setIndex((i) => i + 1)
    else continueWith([])
  }

  function previousRound() {
    if (index === 0) reset()
    else setIndex((i) => i - 1)
  }

  function nextTiebreak() {
    if (tiebreakPick.length !== 1) return
    continueWith([
      ...tiebreaks,
      {
        situation: tiebreakRound.situation.id,
        between: tiebreakRound.between,
        chosen: tiebreakPick[0],
      },
    ])
  }

  // Going back from a tie-break returns to the last round; the tie-breaks are replayed after it.
  function leaveTiebreak() {
    setTiebreaks([])
    setTiebreakRound(null)
    setStage('play')
  }

  function saveJson() {
    downloadJson(
      serializeSession({ person, deck, answers, tiebreaks, notes }),
      exportFileName(person, { extension: 'json' }),
    )
  }

  // « Enregistrer dans la fiche » : the game goes back to the candidate's EC1 sheet. When the sheet opened the game
  // (same browser), it receives the game by message and answers; otherwise the game opens the sheet with the game in
  // the URL fragment, and the sheet saves it on arrival.
  function saveToFiche() {
    if (!LINK.fiche) return
    const game = serializeSession({ person, deck, answers, tiebreaks, notes })
    const origin = LINK.fiche.origin
    const fallback = () =>
      window.location.assign(LINK.fiche.href + '#yeita-match=' + encodeGame(game))
    const opener = window.opener
    if (!opener || opener.closed) return fallback()
    setFicheStatus('envoi')
    let answered = false
    const onAnswer = (event) => {
      if (event.origin !== origin || event.data?.type !== 'yeita-match-enregistre') return
      answered = true
      window.removeEventListener('message', onAnswer)
      setFicheStatus(event.data.ok ? 'ok' : 'erreur:' + (event.data.message || ''))
    }
    window.addEventListener('message', onAnswer)
    try {
      opener.postMessage({ type: 'yeita-match-session', session: game }, origin)
    } catch {
      window.removeEventListener('message', onAnswer)
      return fallback()
    }
    setTimeout(() => {
      if (answered) return
      window.removeEventListener('message', onAnswer)
      fallback()
    }, 2500)
  }

  async function importJson(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const session = parseSession(
        JSON.parse(await file.text()),
        situations,
        tiebreakSituations,
        VALUE_IDS,
        NOTE_MAX_LENGTH,
      )
      if (rankingOf(session.deck, session.answers, session.tiebreaks).pending)
        throw Error('Départage manquant')
      setPerson({
        ...EMPTY_PERSON,
        candidateName: session.candidateName,
        hostName: session.hostName,
        date: session.date,
      })
      setDeck(session.deck)
      setAnswers(session.answers)
      setTiebreaks(session.tiebreaks)
      setNotes(session.notes)
      setIndex(session.deck.length - 1)
      setStage('review')
      setImportError('')
    } catch (e) {
      setImportError('Import impossible : ' + e.message)
    }
  }

  function exportPdf(includeNotes) {
    setPrintWithNotes(includeNotes)
    printWithTitle(exportFileName(person, { notes: includeNotes }).replace(/\.pdf$/, ''))
  }

  return (
    <div className="app-shell">
      <SiteHeader onHome={reset} />
      <main className="main">
        {stage === 'welcome' && (
          <WelcomeScreen
            setupOpen={setupOpen}
            onOpenSetup={() => setSetupOpen(true)}
            onCloseSetup={() => setSetupOpen(false)}
            person={person}
            onPersonChange={updatePerson}
            onStart={start}
            onImport={importJson}
            importError={importError}
          />
        )}
        {stage === 'play' && round && (
          <PlayScreen
            key={round.id}
            round={round}
            index={index}
            total={deck.length}
            required={2}
            selected={selected}
            isLast={index === deck.length - 1}
            onPick={pick}
            onNext={nextRound}
            onBack={previousRound}
          />
        )}
        {stage === 'tiebreak' && tiebreakRound && (
          <PlayScreen
            key={tiebreakRound.situation.id}
            round={tiebreakRound.situation}
            index={null}
            total={null}
            required={1}
            selected={tiebreakPick}
            isLast
            onPick={(cardId) => setTiebreakPick((list) => toggle(list, cardId, 1))}
            onNext={nextTiebreak}
            onBack={leaveTiebreak}
          />
        )}
        {showsProfile && ranking?.dominant && (
          <ProfileScreen
            mode={stage}
            person={person}
            profile={findProfile(profiles, ranking)}
            profiles={profiles}
            cards={cardsPerValue(deck, answers, tiebreaks, VALUE_OF_CARD, VALUE_IDS)}
            tiebreaks={tiebreaks.map((t) => ({
              value: VALUE_OF_CARD.get(t.chosen),
              between: t.between,
            }))}
            dominant={valueById(ranking.dominant)}
            second={valueById(ranking.second)}
            values={values}
            notes={notes}
            onNoteChange={(valueId, text) => setNotes((n) => ({ ...n, [valueId]: text }))}
            printWithNotes={printWithNotes}
            onSaveJson={saveJson}
            onExportPdf={exportPdf}
            canSaveToFiche={!!LINK.fiche && stage !== 'view'}
            onSaveToFiche={saveToFiche}
            ficheStatus={ficheStatus}
          />
        )}
      </main>
      <SiteFooter />
    </div>
  )
}
