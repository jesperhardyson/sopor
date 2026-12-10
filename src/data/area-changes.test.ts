import { describe, expect, it } from 'vitest'
import { parseAreaChangesFile } from './area-changes'
import { DataError } from './static-format'

const change = (over: Record<string, unknown> = {}) => ({
  id: '2027',
  date: '2027-01-01',
  publishedOn: '2026-12-09',
  moved: [
    { place: 'Jularbo', from: 'trakt-8', to: 'trakt-3' },
    { place: 'Baggbo', from: 'trakt-1', to: 'trakt-8' },
  ],
  retired: [],
  ...over,
})

const parse = (changes: unknown[]) => parseAreaChangesFile({ changes }, 'data/avesta/omradesandringar.json')

describe('parseAreaChangesFile', () => {
  it('godtar spec-exemplet', () => {
    expect(parse([change()])).toEqual({ changes: [change()] })
  })

  it('godtar ett nedlagt område med efterföljare', () => {
    const c = change({ id: '2028-delning', moved: [], retired: [{ id: 'trakt-4', replacedBy: ['trakt-4-norr', 'trakt-4-soder'] }] })
    expect(parse([c]).changes[0].retired[0].replacedBy).toEqual(['trakt-4-norr', 'trakt-4-soder'])
  })

  it('nämner filen i felet', () => {
    expect(() => parseAreaChangesFile({}, 'data/x.json')).toThrow(DataError)
    expect(() => parseAreaChangesFile({}, 'data/x.json')).toThrow(/data\/x\.json.*changes/)
  })

  it('kastar när id inte matchar ^[a-z0-9-]+$', () => {
    expect(() => parse([change({ id: '2027 A' })])).toThrow(/"id"/)
  })

  it('kastar när publishedOn ligger efter date', () => {
    expect(() => parse([change({ publishedOn: '2027-01-02' })])).toThrow(/publishedOn/)
  })

  it('kastar vid ogiltigt datum', () => {
    expect(() => parse([change({ date: '2027-02-30' })])).toThrow(/date/)
  })

  it('kastar vid dubblett av ändringens id', () => {
    expect(() => parse([change(), change({ moved: [] })])).toThrow(/dubblett.*2027/)
  })

  it('kastar när samma område läggs ner två gånger', () => {
    const a = change({ id: 'a', moved: [], retired: [{ id: 'trakt-4', replacedBy: ['x'] }] })
    const b = change({ id: 'b', moved: [], retired: [{ id: 'trakt-4', replacedBy: ['y'] }] })
    expect(() => parse([a, b])).toThrow(/trakt-4/)
  })

  it('kastar när replacedBy är tom eller pekar på området självt', () => {
    expect(() => parse([change({ moved: [], retired: [{ id: 'trakt-4', replacedBy: [] }] })])).toThrow(/replacedBy/)
    expect(() => parse([change({ moved: [], retired: [{ id: 'trakt-4', replacedBy: ['trakt-4'] }] })])).toThrow(/replacedBy/)
  })

  it('kastar när en ort flyttar till samma område', () => {
    expect(() => parse([change({ moved: [{ place: 'Jularbo', from: 'trakt-8', to: 'trakt-8' }] })])).toThrow(/Jularbo/)
  })

  it('kastar när ett nedlagt område också står i moved', () => {
    const c = change({ retired: [{ id: 'trakt-8', replacedBy: ['trakt-11'] }] })
    expect(() => parse([c])).toThrow(/trakt-8/)
  })

  it('kastar när en ort saknar namn', () => {
    expect(() => parse([change({ moved: [{ place: ' ', from: 'trakt-8', to: 'trakt-3' }] })])).toThrow(/place/)
  })
})
