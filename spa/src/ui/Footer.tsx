import layoutStyles from '../styles/layout.module.css'

export interface FooterInstallProps {
  /** False when running standalone, already installed, dismissed, or on a
   *  platform with no install path (desktop Safari/Firefox — where push
   *  works in the tab anyway). */
  canOfferInstall: boolean
  /** Opens the platform-aware install dialog (never a direct prompt). */
  onOpenDialog: () => void
}

interface FooterProps {
  install?: FooterInstallProps
}

export function Footer({ install }: FooterProps) {
  const hasGitHub = import.meta.env.VITE_GITHUB_URL
  const hasInstall = !!install?.canOfferInstall

  if (!hasGitHub && !hasInstall) return null

  return (
    <footer className={layoutStyles.footer}>
      <a href="/tos.txt" target="_blank" rel="noopener noreferrer" className={layoutStyles.footerItem}>
        Privacy Policy
      </a>
      {hasInstall ? (
        <>
          <span className={layoutStyles.footerSeparator}>|</span>
          <a href="#" onClick={(e) => { e.preventDefault(); install!.onOpenDialog(); }} className={layoutStyles.footerItem}>
            Install app
          </a>
        </>
      ) : null}
      {hasGitHub && (
        <>
          <span className={layoutStyles.footerSeparator}>|</span>
          <a href={import.meta.env.VITE_GITHUB_URL} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
        </>
      )}
    </footer>
  )
}