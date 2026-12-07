import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeGame, encodeGame, ficheUrl, prenomNom, readLink } from '../src/lib/fiche.js'

test('fiche : seule une adresse du site recrutement (ou un serveur local) est acceptée', () => {
  assert.equal(
    ficheUrl('https://recrutement.yeita.fr/candidatures/ec1.html?id=abc#x').href,
    'https://recrutement.yeita.fr/candidatures/ec1.html?id=abc',
  )
  assert.ok(ficheUrl('http://localhost:8765/candidatures/ec1.html?id=abc'))
  assert.ok(ficheUrl('http://127.0.0.1:8765/candidatures/ec1.html'))
  assert.equal(ficheUrl('http://recrutement.yeita.fr/x'), null)
  assert.equal(ficheUrl('https://recrutement.yeita.fr.evil.com/x'), null)
  assert.equal(ficheUrl('https://evil.com/?recrutement.yeita.fr'), null)
  assert.equal(ficheUrl('javascript:alert(1)'), null)
  assert.equal(ficheUrl('pas une adresse'), null)
  assert.equal(ficheUrl(''), null)
})

test('partie : aller-retour dans l’adresse, accents compris', () => {
  const partie = {
    format: 'yeita-match-session',
    candidateName: 'Léna Garnier',
    notes: { a: 'Déjà « vu » ✓' },
  }
  const code = encodeGame(partie)
  assert.match(code, /^[A-Za-z0-9_-]+$/)
  assert.deepEqual(decodeGame(code), partie)
})

test('adresse : fiche, noms et partie à voir', () => {
  const voir = encodeGame({ format: 'yeita-match-session' })
  const l = readLink({
    search:
      '?fiche=' +
      encodeURIComponent('https://recrutement.yeita.fr/candidatures/ec1.html?id=1') +
      '&candidat=L%C3%A9na%20Garnier&maitre=Peter',
    hash: '#voir=' + voir,
  })
  assert.equal(l.fiche.hostname, 'recrutement.yeita.fr')
  assert.equal(l.candidat, 'Léna Garnier')
  assert.equal(l.maitre, 'Peter')
  assert.deepEqual(l.voir, { format: 'yeita-match-session' })
  const vide = readLink({ search: '?fiche=https%3A%2F%2Fevil.com', hash: '#voir=%%%' })
  assert.equal(vide.fiche, null)
  assert.equal(vide.voir, null)
})

test('Prénom NOM', () => {
  assert.equal(prenomNom('camille rousseau'), 'Camille ROUSSEAU')
  assert.equal(prenomNom('ROUSSEAU Camille'), 'Camille ROUSSEAU')
  assert.equal(prenomNom('Jean-pierre de la Tour'), 'Jean-Pierre DE LA TOUR')
  assert.equal(prenomNom('  léa  '), 'Léa')
  assert.equal(prenomNom(''), '')
})
