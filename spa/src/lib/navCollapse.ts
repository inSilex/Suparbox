// Nav selector collapse: how many of the rightmost top-bar selectors should
// be icon-only to fit. Pure decision function — the caller (MenuBar) does
// the measuring and feeds it the numbers.

export interface CollapseFitInput {
  /** inner clientWidth − total content width (children + gaps + padding).
   *  Negative means the bar overflows. Unlike scrollWidth, this reports
   *  true slack when content fits, which the re-expand test needs. */
  slack: number
  /** The same slack with the leftmost collapsed selector re-expanded
   *  (the caller measures it with a trial class swap). Infinity when
   *  there is no candidate. */
  slackIfExpanded: number
  /** Selectors currently icon-only (collapsed from the right end). */
  collapsedCount: number
  /** Selectors rendered in total. */
  itemCount: number
}

/** Require 1px of slack before re-expanding, so sub-pixel measurements
 *  don't flap. */
const EXPAND_MARGIN = 1

/**
 * The next collapsed-count to render, or null when the current state is
 * stable. Collapsing is greedy — one more selector per call while the bar
 * overflows. Re-expansion only happens when re-expanding the leftmost
 * collapsed selector still leaves the bar fitting with room to spare, and
 * always re-expands leftmost-first: the important selectors sit on the
 * left, so they come back first.
 */
export function nextCollapseCount(input: CollapseFitInput): number | null {
  const { slack, slackIfExpanded, collapsedCount, itemCount } = input
  if (slack < 0) {
    return collapsedCount < itemCount ? collapsedCount + 1 : null
  }
  if (collapsedCount > 0 && slackIfExpanded >= EXPAND_MARGIN) {
    return collapsedCount - 1
  }
  return null
}