import { useLayoutEffect, useRef, useState } from 'react'
import layoutStyles from '../styles/layout.module.css'
import { nextCollapseCount } from '../lib/navCollapse'
import { usageLines, type MembershipUsageCopy, type MembershipUsageItem } from '../lib/membershipUsage'
import type { ArboxUserProfile, ArboxMembership, ArboxClubLocation } from '../api/arbox'

export function MenuBar(props: {
  profile: ArboxUserProfile | null
  onLogout: () => void
  memberships: ArboxMembership[]
  selectedMembershipId: number | null
  onMembershipChange: (id: number) => void
  locations: ArboxClubLocation[]
  selectedLocationId: number | null
  onLocationChange: (id: number) => void
  filterLocations?: [number, string][]
  selectedFilterLocationId?: number | null
  onFilterLocationChange?: (id: number) => void
  activeTab?: string
  // Monthly lesson quota from the feed's memberships section, plus the
  // server-provided wording for it (translations endpoint). See
  // lib/membershipUsage.ts.
  feedMemberships?: MembershipUsageItem[]
  membershipCopy?: MembershipUsageCopy
}) {
  const [showMemberships, setShowMemberships] = useState(false)
  const [showLocations, setShowLocations] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [showProfile, setShowProfile] = useState(false)

  const selectedMembership = props.memberships.find(m => m.id === props.selectedMembershipId)
  const selectedLocation = props.locations.find(l => l.id === props.selectedLocationId)
  const isDisabled = props.activeTab !== 'schedule'

  const locationLabel = selectedLocation?.name || 'Location'
  const membershipLabel = selectedMembership?.membership_types?.name || 'Membership'
  const filterLabel = props.selectedFilterLocationId
    ? props.filterLocations?.find(([id]) => id === props.selectedFilterLocationId)?.[1] || 'Filter'
    : 'All'
  const profileName = props.profile?.first_name

  // The quota line follows the selected membership; fall back to the
  // first feed item when nothing is selected.
  const usageItem = props.feedMemberships?.find(m => m.id === props.selectedMembershipId) ?? props.feedMemberships?.[0] ?? null
  const usage = usageLines(usageItem, props.membershipCopy)

  // Collapsible elements in render order. Collapsing eats from the right
  // end, so the membership selector goes icon-only first, then the
  // profile name; the location selector collapses last — the most
  // important element sits furthest from the collapse.
  const collapseOrder = [
    ...(props.locations.length > 0 ? ['location'] : []),
    ...(props.filterLocations && props.filterLocations.length > 0 ? ['filter'] : []),
    ...(props.memberships.length > 0 ? ['membership'] : []),
    ...(props.profile ? ['profile'] : []),
  ]

  // The bar either fits or it doesn't — measure it, and collapse the
  // minimum number of rightmost elements (selectors, then the profile
  // name) to make it fit; re-expand them leftmost-first as room appears.
  // Slack is computed from the children's widths (scrollWidth floors at
  // clientWidth, so it can't report slack when everything fits — the
  // re-expand test needs a true signed value). The re-expand test measures
  // with a trial class swap: un-collapse the candidate, measure, revert —
  // all inside this layout effect, so no paint ever shows the swap. See
  // lib/navCollapse.ts.
  const innerRef = useRef<HTMLDivElement>(null)
  const [collapsedCount, setCollapsedCount] = useState(0)
  const isCollapsed = (key: string) => collapseOrder.indexOf(key) >= collapseOrder.length - collapsedCount

  useLayoutEffect(() => {
    const inner = innerRef.current
    if (!inner) return
    const recompute = () => {
      const cs = getComputedStyle(inner)
      const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
      const kids = Array.from(inner.children) as HTMLElement[]
      const gap = parseFloat(cs.columnGap) || 0
      // Total width the bar needs in its current render state.
      const need = () =>
        kids.reduce((sum, kid) => sum + kid.offsetWidth, 0) + gap * (kids.length - 1) + pad
      const items = Array.from(inner.querySelectorAll<HTMLElement>('[data-collapse-item]'))
      // Leftmost collapsed element — the first candidate to come back.
      const candidate = items[items.length - collapsedCount]
      const candidateBtn = candidate?.querySelector<HTMLElement>('button')
      const candidateLabel = candidate?.querySelector<HTMLElement>('[data-collapse-label]')
      const slack = inner.clientWidth - need()
      let slackIfExpanded = Number.POSITIVE_INFINITY
      if (candidateBtn && candidateLabel) {
        candidateBtn.classList.remove(layoutStyles.navBtnCollapsed)
        candidateLabel.classList.remove(layoutStyles.navBtnLabelCollapsed)
        slackIfExpanded = inner.clientWidth - need()
        candidateBtn.classList.add(layoutStyles.navBtnCollapsed)
        candidateLabel.classList.add(layoutStyles.navBtnLabelCollapsed)
      }
      const next = nextCollapseCount({ slack, slackIfExpanded, collapsedCount, itemCount: items.length })
      if (next !== null) setCollapsedCount(next)
    }
    // Publish the topbar's real height as a CSS variable so sticky elements
    // below it (the tab bar) pin exactly underneath instead of using a
    // hardcoded offset that drifts whenever the bar's content changes.
    const topbarEl = inner.parentElement as HTMLElement
    const publishHeight = () => {
      document.documentElement.style.setProperty('--topbar-h', `${topbarEl.offsetHeight}px`)
    }
    recompute()
    publishHeight()
    const observer = new ResizeObserver(() => {
      recompute()
      publishHeight()
    })
    observer.observe(inner)
    observer.observe(topbarEl)
    return () => observer.disconnect()
  }, [collapsedCount, locationLabel, membershipLabel, filterLabel, profileName])

  return (
    <div className={layoutStyles.topbar}>
      <div className={layoutStyles.topbarInner} ref={innerRef}>
        <div className={layoutStyles.topbarLeft}>
          <div className={layoutStyles.brand}>
            <img src="/logo.png" alt="" className={layoutStyles.brandLogo} />
            Suparbox
          </div>
          <div className={layoutStyles.topbarNav}>
            {props.locations.length > 0 && (
              <div className={layoutStyles.navItem} data-collapse-item>
                <button
                  className={`${layoutStyles.navBtn} ${showLocations ? layoutStyles.active : ''} ${isCollapsed('location') ? layoutStyles.navBtnCollapsed : ''}`}
                  onClick={() => { setShowLocations(!showLocations); setShowMemberships(false); setShowFilters(false); setShowProfile(false); }}
                  aria-label={locationLabel}
                  title={locationLabel}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
                  <span className={`${layoutStyles.navBtnLabel} ${isCollapsed('location') ? layoutStyles.navBtnLabelCollapsed : ''}`} data-collapse-label>{locationLabel}</span>
                </button>
                {showLocations && (
                  <div className={layoutStyles.navDropdown}>
                    {props.locations.map(l => (
                      <button 
                        key={l.id} 
                        className={`${layoutStyles.dropdownItem} ${l.id === props.selectedLocationId ? layoutStyles.active : ''}`}
                        onClick={() => { props.onLocationChange(l.id); setShowLocations(false); }}
                      >
                        {l.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {props.filterLocations && props.filterLocations.length > 0 && (
              <div className={layoutStyles.navItem} data-collapse-item>
                <button 
                  className={`${layoutStyles.navBtn} ${showFilters ? layoutStyles.active : ''} ${isDisabled ? layoutStyles.disabled : ''} ${isCollapsed('filter') ? layoutStyles.navBtnCollapsed : ''}`} 
                  onClick={() => { if (!isDisabled) { setShowFilters(!showFilters); setShowMemberships(false); setShowLocations(false); setShowProfile(false); } }}
                  aria-label={filterLabel}
                  title={filterLabel}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
                  <span className={`${layoutStyles.navBtnLabel} ${isCollapsed('filter') ? layoutStyles.navBtnLabelCollapsed : ''}`} data-collapse-label>{filterLabel}</span>
                </button>
                {showFilters && (
                  <div className={layoutStyles.navDropdown}>
                    {props.filterLocations.map(([id, name]) => (
                      <button 
                        key={id} 
                        className={`${layoutStyles.dropdownItem} ${props.selectedFilterLocationId === id ? layoutStyles.active : ''} ${isDisabled ? layoutStyles.disabled : ''}`}
                        onClick={() => { props.onFilterLocationChange?.(id); setShowFilters(false); }}
                      >
                        {name}
                      </button>
                    ))}
                    <button 
                      key="all"
                      className={`${layoutStyles.dropdownItem} ${!props.selectedFilterLocationId ? layoutStyles.active : ''} ${isDisabled ? layoutStyles.disabled : ''}`}
                      onClick={() => { props.onFilterLocationChange?.(0); setShowFilters(false); }}
                    >
                      All
                    </button>
                  </div>
                )}
              </div>
            )}
            {props.memberships.length > 0 && (
                <div className={layoutStyles.navItem} data-collapse-item>
                  <button 
                    className={`${layoutStyles.navBtn} ${showMemberships ? layoutStyles.active : ''} ${isDisabled ? layoutStyles.disabled : ''} ${isCollapsed('membership') ? layoutStyles.navBtnCollapsed : ''}`} 
                    onClick={() => { if (!isDisabled) { setShowMemberships(!showMemberships); setShowLocations(false); setShowFilters(false); setShowProfile(false); } }}
                    aria-label={membershipLabel}
                    title={membershipLabel}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>
                    <span className={`${layoutStyles.navBtnLabel} ${isCollapsed('membership') ? layoutStyles.navBtnLabelCollapsed : ''}`} data-collapse-label>{membershipLabel}</span>
                  </button>
                  {showMemberships && (
                      <div className={layoutStyles.navDropdown}>
                        {props.memberships.map(m => (
                            <button
                                key={m.id}
                                className={`${layoutStyles.dropdownItem} ${m.id === props.selectedMembershipId ? layoutStyles.active : ''} ${isDisabled ? layoutStyles.disabled : ''}`}
                                onClick={() => { if (!isDisabled) { props.onMembershipChange(m.id); setShowMemberships(false); } }}
                            >
                              {m.membership_types?.name}
                            </button>
                        ))}
                      </div>
                  )}
                </div>
            )}
          </div>
        </div>

        <div className={layoutStyles.topbarRight}>
          {props.profile && (
            <div className={layoutStyles.profileItem} data-collapse-item>
              <button
                className={`${layoutStyles.profileBtn} ${isCollapsed('profile') ? layoutStyles.navBtnCollapsed : ''}`}
                onClick={() => { setShowProfile(!showProfile); setShowLocations(false); setShowMemberships(false); setShowFilters(false); }}
                aria-label={profileName}
                title={profileName}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                <span className={`${layoutStyles.navBtnLabel} ${isCollapsed('profile') ? layoutStyles.navBtnLabelCollapsed : ''}`} data-collapse-label>{profileName}</span>
              </button>
              {showProfile && (
                <div className={`${layoutStyles.navDropdown} ${layoutStyles.navDropdownRight} ${layoutStyles.profileBubble}`}>
                  <div className={layoutStyles.profileBubbleName}>{profileName}</div>
                  <div className={layoutStyles.profileBubbleEmail}>{props.profile.email}</div>
                  {(usage.primary || usage.secondary) && (
                    <div className={layoutStyles.profileBubbleUsage}>
                      {usage.primary && <div className={layoutStyles.profileBubbleUsagePrimary}>{usage.primary}</div>}
                      {usage.secondary && <div className={layoutStyles.profileBubbleUsageSecondary}>{usage.secondary}</div>}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          <button className={`${layoutStyles.btn} ${layoutStyles.btnLogout}`} onClick={props.onLogout} title="Logout">
            <span className={layoutStyles.btnLogoutLabel}>Logout</span>
            <svg className={layoutStyles.btnLogoutIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>
          </button>
        </div>
      </div>
      {(showMemberships || showLocations || showFilters || showProfile) && <div className={layoutStyles.dropdownOverlay} onClick={() => { setShowMemberships(false); setShowLocations(false); setShowFilters(false); setShowProfile(false); }} />}
    </div>
  )
}