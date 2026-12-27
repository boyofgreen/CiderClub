/** Taps in the tasting room. The website copy also says "eight on tap". */
export const TAP_COUNT = 8

export const MAX_TAP_NAME_LENGTH = 60
export const MAX_TAP_NOTE_LENGTH = 140

/** First sentence of a product description, if it is short enough to use as a tap note. */
export function suggestedNote(description: string | null): string {
  const text = (description ?? '').replace(/\s+/g, ' ').trim()
  const sentence = /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text
  return sentence.length <= MAX_TAP_NOTE_LENGTH ? sentence : ''
}
