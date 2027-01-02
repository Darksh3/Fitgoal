import styles from "./hal-loader.module.css"

type HalLoaderProps = {
  /** Keep the surrounding layout dimensions stable while loading. */
  size?: number
  className?: string
  /** Brand accent adapts to the current theme. Use current on colored buttons
   * and lime on screens intentionally fixed to a dark background. */
  tone?: "brand" | "current" | "lime"
}

/** The Hal-inspired hex dumbbell; the outer SVG stays still while the centered
 * silhouette rotates. The existing loading text/status remains the a11y label. */
export default function HalLoader({ size = 24, className = "", tone = "brand" }: HalLoaderProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      viewBox="0 0 32 32"
      className={`${styles.loader} ${tone === "brand" ? styles.brand : tone === "lime" ? styles.lime : ""} ${className}`}
      aria-hidden="true"
      focusable="false"
      data-hal-loader=""
    >
      <g className={styles.rotor} fill="currentColor">
        <path d="M6 8H10L12 10V14H20V10L22 8H26L29 11V21L26 24H22L20 22V18H12V22L10 24H6L3 21V11Z" />
      </g>
    </svg>
  )
}
